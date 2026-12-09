/**
 * Reusable Interactive Chessboard Controller
 * Powers both the Landing Hero live tactic board and the Full Trainer Workspace.
 * Features pointer drag-and-drop, tap-to-move, promotion picker, SVG [%cal]/[%csl]
 * annotations, zero-latency Web Audio feedback, and responsive square sizing.
 */
(function (global) {
    'use strict';

    const PIECE_SVG_CLASSES = ['wk', 'wq', 'wr', 'wb', 'wn', 'wp', 'bk', 'bq', 'br', 'bb', 'bn', 'bp'];
    const COLOR_MAP = {
        G: 'rgba(16, 185, 129, 0.78)',
        R: 'rgba(239, 68, 68, 0.78)',
        B: 'rgba(59, 130, 246, 0.78)',
        Y: 'rgba(234, 179, 8, 0.82)'
    };

    let sharedAudioCtx = null;
    let boardInstanceCounter = 0;

    function playChessSound(type, enabled = true) {
        if (!enabled) return;
        try {
            if (!sharedAudioCtx) {
                const AudioCtor = global.AudioContext || global.webkitAudioContext;
                if (AudioCtor) sharedAudioCtx = new AudioCtor();
            }
            if (!sharedAudioCtx) return;
            if (sharedAudioCtx.state === 'suspended') {
                sharedAudioCtx.resume().catch(() => {});
            }
            const now = sharedAudioCtx.currentTime;

            if (type === 'move') {
                const osc = sharedAudioCtx.createOscillator();
                const gain = sharedAudioCtx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(195, now);
                osc.frequency.exponentialRampToValueAtTime(68, now + 0.065);
                gain.gain.setValueAtTime(0.32, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
                osc.connect(gain);
                gain.connect(sharedAudioCtx.destination);
                osc.start(now);
                osc.stop(now + 0.08);
            } else if (type === 'capture') {
                const osc = sharedAudioCtx.createOscillator();
                const gain = sharedAudioCtx.createGain();
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(260, now);
                osc.frequency.exponentialRampToValueAtTime(52, now + 0.085);
                gain.gain.setValueAtTime(0.38, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
                osc.connect(gain);
                gain.connect(sharedAudioCtx.destination);
                osc.start(now);
                osc.stop(now + 0.095);
            } else if (type === 'correct') {
                [523.25, 659.25, 783.99].forEach((freq, i) => {
                    const osc = sharedAudioCtx.createOscillator();
                    const gain = sharedAudioCtx.createGain();
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(freq, now + i * 0.055);
                    gain.gain.setValueAtTime(0.16, now + i * 0.055);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.2);
                    osc.connect(gain);
                    gain.connect(sharedAudioCtx.destination);
                    osc.start(now + i * 0.055);
                    osc.stop(now + i * 0.055 + 0.21);
                });
            } else if (type === 'wrong') {
                const osc = sharedAudioCtx.createOscillator();
                const gain = sharedAudioCtx.createGain();
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(145, now);
                osc.frequency.linearRampToValueAtTime(108, now + 0.16);
                gain.gain.setValueAtTime(0.22, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
                osc.connect(gain);
                gain.connect(sharedAudioCtx.destination);
                osc.start(now);
                osc.stop(now + 0.19);
            }
        } catch {
            // Audio unavailable
        }
    }

    class ChessBoardUI {
        constructor(options) {
            this.boardEl = options.boardEl;
            this.ranksEl = options.ranksEl || null;
            this.filesEl = options.filesEl || null;
            this.engine = options.engine;
            this.onAttemptMove = options.onAttemptMove; // (fromSq, toSq, promotion) => boolean | 'pending_promo'
            this.canInteract = options.canInteract || (() => true);
            this.isSoundEnabled = options.isSoundEnabled || (() => true);

            this.flipped = false;
            this.selectedSq = -1;
            this.lastMoveSquares = [];
            this.pieceElements = {};
            this.annotations = { arrows: [], squares: [] };

            this.isDragging = false;
            this.dragPieceEl = null;
            this.dragFromSq = -1;
            this.dragMoved = false;
            this.dragStartClientX = 0;
            this.dragStartClientY = 0;
            this.activePointerId = null;

            this.svgOverlay = null;
            this.promoOverlay = null;
            this.pendingPromo = null;
            this.instanceId = ++boardInstanceCounter;

            this._boundPointerMove = this._onPointerMove.bind(this);
            this._boundPointerUp = this._onPointerUp.bind(this);
            this._boundWindowBlur = this._cancelActiveDrag.bind(this);
            this._bindEvents();
            this.render(true);
        }

        _bindEvents() {
            this.boardEl.addEventListener('pointerdown', (e) => this._onPointerDown(e));
            document.addEventListener('pointermove', this._boundPointerMove);
            document.addEventListener('pointerup', this._boundPointerUp);
            document.addEventListener('pointercancel', this._boundPointerUp);
            window.addEventListener('blur', this._boundWindowBlur);
        }

        destroy() {
            this.cancelPromotion();
            document.removeEventListener('pointermove', this._boundPointerMove);
            document.removeEventListener('pointerup', this._boundPointerUp);
            document.removeEventListener('pointercancel', this._boundPointerUp);
            window.removeEventListener('blur', this._boundWindowBlur);
        }

        cancelPromotion() {
            this.pendingPromo = null;
            if (this.promoOverlay) {
                this.promoOverlay.remove();
                this.promoOverlay = null;
            }
        }

        _cancelActiveDrag() {
            if (!this.isDragging) return;
            const pDiv = this.dragPieceEl;
            const fromSq = this.dragFromSq;
            this.isDragging = false;
            this.dragPieceEl = null;
            this.dragFromSq = -1;
            this.dragMoved = false;
            this.activePointerId = null;
            if (pDiv) {
                pDiv.classList.remove('dragging');
                if (fromSq !== -1) pDiv.style.transform = this.getSquareTransform(fromSq);
            }
        }

        setFlipped(flipped) {
            this.flipped = !!flipped;
            this.render(true);
        }

        setLastMove(squares) {
            this.lastMoveSquares = Array.isArray(squares) ? squares : [];
            this._syncHighlights();
        }

        setAnnotations(arrows = [], squares = []) {
            this.annotations = {
                arrows: Array.isArray(arrows) ? arrows : [],
                squares: Array.isArray(squares) ? squares : []
            };
            this._renderOverlay();
        }

        getSquareTransform(sq) {
            const file = sq % 8;
            const rank = Math.floor(sq / 8);
            const visCol = this.flipped ? 7 - file : file;
            const visRow = this.flipped ? 7 - rank : rank;
            return `translate(${visCol * 100}%, ${visRow * 100}%)`;
        }

        getSquareFromEvent(e) {
            const rect = this.boardEl.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            if (x < 0 || x >= rect.width || y < 0 || y >= rect.height) return -1;
            const visCol = Math.floor((x / rect.width) * 8);
            const visRow = Math.floor((y / rect.height) * 8);
            const file = this.flipped ? 7 - visCol : visCol;
            const rank = this.flipped ? 7 - visRow : visRow;
            return rank * 8 + file;
        }

        _updateCoordinates() {
            if (this.ranksEl) {
                const ranks = this.flipped ? [1, 2, 3, 4, 5, 6, 7, 8] : [8, 7, 6, 5, 4, 3, 2, 1];
                this.ranksEl.innerHTML = ranks.map((r) => `<span>${r}</span>`).join('');
            }
            if (this.filesEl) {
                const files = this.flipped ? ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'] : ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
                this.filesEl.innerHTML = files.map((f) => `<span>${f}</span>`).join('');
            }
        }

        render(fullRedraw = false) {
            if (fullRedraw || this.boardEl.querySelectorAll('.square').length !== 64) {
                this.cancelPromotion();
                this._updateCoordinates();
                this.boardEl.innerHTML = '';
                this.pieceElements = {};

                for (let r = 0; r < 8; r++) {
                    for (let c = 0; c < 8; c++) {
                        const engineSq = this.flipped ? (7 - r) * 8 + (7 - c) : r * 8 + c;
                        const isLight = (r + c) % 2 === 0;
                        const sqDiv = document.createElement('div');
                        sqDiv.className = `square ${isLight ? 'light' : 'dark'}`;
                        sqDiv.dataset.sq = String(engineSq);
                        this.boardEl.appendChild(sqDiv);
                    }
                }

                for (let sq = 0; sq < 64; sq++) {
                    const piece = this.engine.board[sq];
                    if (piece) {
                        const pDiv = document.createElement('div');
                        const cls = piece.color + piece.type;
                        pDiv.className = `piece ${cls}`;
                        pDiv.dataset.sq = String(sq);
                        pDiv.style.transform = this.getSquareTransform(sq);
                        this.boardEl.appendChild(pDiv);
                        this.pieceElements[sq] = pDiv;
                    }
                }

                this.svgOverlay = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                this.svgOverlay.setAttribute('viewBox', '0 0 800 800');
                this.svgOverlay.setAttribute('class', 'board-annotations-svg');
                this.svgOverlay.setAttribute('aria-hidden', 'true');
                this.boardEl.appendChild(this.svgOverlay);
            }
            this._syncHighlights();
            this._renderOverlay();
        }

        _syncHighlights() {
            this.boardEl.querySelectorAll('.square').forEach((el) => {
                el.classList.remove('highlight-last', 'in-check');
            });
            for (const sq of this.lastMoveSquares) {
                const el = this.boardEl.querySelector(`.square[data-sq="${sq}"]`);
                if (el) el.classList.add('highlight-last');
            }
            // Highlight king in check
            if (this.engine.isKingInCheck(this.engine.turn)) {
                for (let sq = 0; sq < 64; sq++) {
                    const p = this.engine.board[sq];
                    if (p && p.color === this.engine.turn && p.type === 'k') {
                        const el = this.boardEl.querySelector(`.square[data-sq="${sq}"]`);
                        if (el) el.classList.add('in-check');
                        break;
                    }
                }
            }
        }

        _renderOverlay() {
            if (!this.svgOverlay) return;
            const { arrows, squares } = this.annotations;
            let content = '';

            // Colored squares [%csl Gd5,Rf7]
            for (const item of squares) {
                const code = item[0].toUpperCase();
                const sqStr = item.slice(1, 3).toLowerCase();
                const sq = this.engine.algebraicToSquare(sqStr);
                if (sq === -1) continue;
                const file = sq % 8;
                const rank = Math.floor(sq / 8);
                const col = this.flipped ? 7 - file : file;
                const row = this.flipped ? 7 - rank : rank;
                const fill = COLOR_MAP[code] || COLOR_MAP.G;
                content += `<rect x="${col * 100}" y="${row * 100}" width="100" height="100" fill="${fill}" opacity="0.42" />`;
            }

            // Arrows [%cal Ge2e4]
            const usedColors = new Set();
            let arrowPaths = '';
            for (const item of arrows) {
                const code = item[0].toUpperCase();
                const fromSq = this.engine.algebraicToSquare(item.slice(1, 3).toLowerCase());
                const toSq = this.engine.algebraicToSquare(item.slice(3, 5).toLowerCase());
                if (fromSq === -1 || toSq === -1 || fromSq === toSq) continue;
                usedColors.add(code);

                const x1 = (this.flipped ? 7 - (fromSq % 8) : fromSq % 8) * 100 + 50;
                const y1 = (this.flipped ? 7 - Math.floor(fromSq / 8) : Math.floor(fromSq / 8)) * 100 + 50;
                const x2 = (this.flipped ? 7 - (toSq % 8) : toSq % 8) * 100 + 50;
                const y2 = (this.flipped ? 7 - Math.floor(toSq / 8) : Math.floor(toSq / 8)) * 100 + 50;

                const dx = x2 - x1;
                const dy = y2 - y1;
                const len = Math.hypot(dx, dy);
                const shorten = 18;
                const ex = x1 + (dx * Math.max(10, len - shorten)) / len;
                const ey = y1 + (dy * Math.max(10, len - shorten)) / len;
                const color = COLOR_MAP[code] || COLOR_MAP.G;

                arrowPaths += `<line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="${color}" stroke-width="14" stroke-linecap="round" marker-end="url(#arrow-${this.instanceId}-${code})" />`;
            }

            let defs = '<defs>';
            for (const code of usedColors) {
                const color = COLOR_MAP[code] || COLOR_MAP.G;
                defs += `<marker id="arrow-${this.instanceId}-${code}" markerWidth="4" markerHeight="4" refX="2.3" refY="2" orient="auto"><polygon points="0 0, 4 2, 0 4" fill="${color}" /></marker>`;
            }
            defs += '</defs>';

            this.svgOverlay.innerHTML = defs + content + arrowPaths;
        }

        clearSelection() {
            this.selectedSq = -1;
            this.boardEl.querySelectorAll('.square').forEach((sq) => {
                sq.classList.remove('legal-move', 'capture', 'selected');
            });
        }

        highlightLegalMoves(moves) {
            this.boardEl.querySelectorAll('.square').forEach((sq) => {
                sq.classList.remove('legal-move', 'capture');
            });
            for (const m of moves) {
                const el = this.boardEl.querySelector(`.square[data-sq="${m.to}"]`);
                if (el) {
                    el.classList.add('legal-move');
                    if (this.engine.board[m.to] || m.type === 'ep') {
                        el.classList.add('capture');
                    }
                }
            }
        }

        flashBoard(type) {
            const cls = type === 'correct' ? 'highlight-correct' : 'highlight-wrong';
            this.boardEl.querySelectorAll('.square').forEach((el) => el.classList.add(cls));
            setTimeout(() => {
                this.boardEl.querySelectorAll('.square').forEach((el) => el.classList.remove(cls));
            }, 300);
        }

        animateMove(move) {
            const pDiv = this.pieceElements[move.from];
            if (!pDiv) {
                this.render(true);
                return;
            }

            if (this.pieceElements[move.to]) {
                this.pieceElements[move.to].remove();
                delete this.pieceElements[move.to];
            }

            if (move.type === 'ep') {
                const movingPiece = this.engine.board[move.from] || this.engine.board[move.to];
                const capSq = (movingPiece && movingPiece.color === 'w') ? move.to + 8 : move.to - 8;
                if (this.pieceElements[capSq]) {
                    this.pieceElements[capSq].remove();
                    delete this.pieceElements[capSq];
                }
            }

            pDiv.style.transform = this.getSquareTransform(move.to);
            pDiv.dataset.sq = String(move.to);
            this.pieceElements[move.to] = pDiv;
            delete this.pieceElements[move.from];

            if (move.promotion) {
                const moving = this.engine.board[move.from];
                const color = moving ? moving.color : (pDiv.classList.contains('wp') ? 'w' : 'b');
                PIECE_SVG_CLASSES.forEach((c) => pDiv.classList.remove(c));
                pDiv.classList.add(color + move.promotion);
            }

            if (move.type === 'castle_k') {
                const rFrom = move.to + 1;
                const rTo = move.to - 1;
                const rDiv = this.pieceElements[rFrom];
                if (rDiv) {
                    rDiv.style.transform = this.getSquareTransform(rTo);
                    rDiv.dataset.sq = String(rTo);
                    this.pieceElements[rTo] = rDiv;
                    delete this.pieceElements[rFrom];
                }
            } else if (move.type === 'castle_q') {
                const rFrom = move.to - 2;
                const rTo = move.to + 1;
                const rDiv = this.pieceElements[rFrom];
                if (rDiv) {
                    rDiv.style.transform = this.getSquareTransform(rTo);
                    rDiv.dataset.sq = String(rTo);
                    this.pieceElements[rTo] = rDiv;
                    delete this.pieceElements[rFrom];
                }
            }
        }

        _onPointerDown(e) {
            if (!this.canInteract() || this.pendingPromo) return;
            if (this.isDragging) return; // Ignore secondary pointer landing mid-drag
            if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;

            const sq = this.getSquareFromEvent(e);
            if (sq === -1) return;

            const clickedPiece = this.engine.board[sq];

            // If a square was selected and user tapped a legal destination
            if (this.selectedSq !== -1 && this.selectedSq !== sq) {
                const legalMoves = this.engine.generateLegalMoves();
                const isDest = legalMoves.some((m) => m.from === this.selectedSq && m.to === sq);
                if (isDest) {
                    this._tryMove(this.selectedSq, sq);
                    this.clearSelection();
                    return;
                }
            }

            if (clickedPiece && clickedPiece.color === this.engine.turn) {
                e.preventDefault();
                this.clearSelection();
                this.selectedSq = sq;
                const sqEl = this.boardEl.querySelector(`.square[data-sq="${sq}"]`);
                if (sqEl) sqEl.classList.add('selected');

                const legalMoves = this.engine.generateLegalMoves().filter((m) => m.from === sq);
                this.highlightLegalMoves(legalMoves);

                const pDiv = this.pieceElements[sq];
                if (pDiv) {
                    this.isDragging = true;
                    this.activePointerId = e.pointerId;
                    this.dragPieceEl = pDiv;
                    this.dragFromSq = sq;
                    this.dragMoved = false;
                    this.dragStartClientX = e.clientX;
                    this.dragStartClientY = e.clientY;
                    pDiv.classList.add('dragging');
                }
            } else {
                this.clearSelection();
            }
        }

        _onPointerMove(e) {
            if (!this.isDragging || !this.dragPieceEl) return;
            if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
            const dx = e.clientX - this.dragStartClientX;
            const dy = e.clientY - this.dragStartClientY;
            if (!this.dragMoved && Math.hypot(dx, dy) > 4) {
                this.dragMoved = true;
            }
            if (this.dragMoved) {
                const rect = this.boardEl.getBoundingClientRect();
                const sqSize = rect.width / 8;
                const x = e.clientX - rect.left - sqSize / 2;
                const y = e.clientY - rect.top - sqSize / 2;
                this.dragPieceEl.style.transform = `translate(${x}px, ${y}px) scale(1.14)`;
            }
        }

        _onPointerUp(e) {
            if (!this.isDragging) return;
            if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
            const pDiv = this.dragPieceEl;
            const fromSq = this.dragFromSq;
            const moved = this.dragMoved;

            this.isDragging = false;
            this.dragPieceEl = null;
            this.dragFromSq = -1;
            this.dragMoved = false;
            this.activePointerId = null;

            if (pDiv) pDiv.classList.remove('dragging');

            if (!moved) {
                if (pDiv) pDiv.style.transform = this.getSquareTransform(fromSq);
                return;
            }

            if (e.type !== 'pointercancel') {
                const toSq = this.getSquareFromEvent(e);
                if (toSq !== -1 && toSq !== fromSq) {
                    const legalMoves = this.engine.generateLegalMoves();
                    const isDest = legalMoves.some((m) => m.from === fromSq && m.to === toSq);
                    if (isDest) {
                        const result = this._tryMove(fromSq, toSq);
                        this.clearSelection();
                        if (result === true) {
                            return;
                        }
                        if (result === 'pending_promo') {
                            if (pDiv) pDiv.style.transform = this.getSquareTransform(fromSq);
                            return;
                        }
                    }
                }
            }

            // Snap piece cleanly back to origin square when dropped outside or move rejected
            if (pDiv) pDiv.style.transform = this.getSquareTransform(fromSq);
        }

        _tryMove(fromSq, toSq) {
            const matching = this.engine.generateLegalMoves().filter((m) => m.from === fromSq && m.to === toSq);
            if (matching.length === 0) return false;

            if (matching.some((m) => m.promotion)) {
                this._openPromotionPicker(fromSq, toSq, this.engine.turn);
                return 'pending_promo';
            }
            if (this.onAttemptMove) {
                return Boolean(this.onAttemptMove(fromSq, toSq, null));
            }
            return false;
        }

        _openPromotionPicker(fromSq, toSq, color) {
            this.cancelPromotion();
            this.pendingPromo = { fromSq, toSq };
            const picker = document.createElement('div');
            this.promoOverlay = picker;
            picker.className = 'promo-picker-overlay';
            picker.setAttribute('role', 'dialog');
            picker.setAttribute('aria-label', 'Choose promotion piece');

            const card = document.createElement('div');
            card.className = 'promo-picker-card';
            const title = document.createElement('div');
            title.className = 'promo-picker-title';
            title.textContent = 'Promote Pawn';
            card.appendChild(title);

            const grid = document.createElement('div');
            grid.className = 'promo-picker-grid';
            const pieces = [
                { code: 'q', label: 'Queen' },
                { code: 'r', label: 'Rook' },
                { code: 'b', label: 'Bishop' },
                { code: 'n', label: 'Knight' }
            ];
            for (const p of pieces) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'promo-piece-btn';
                btn.setAttribute('aria-label', p.label);
                btn.innerHTML = `<span class="piece-preview ${color}${p.code}"></span><span>${p.label}</span>`;
                btn.addEventListener('click', () => {
                    const pending = this.pendingPromo;
                    this.cancelPromotion();
                    if (pending && this.onAttemptMove) {
                        const ok = this.onAttemptMove(pending.fromSq, pending.toSq, p.code);
                        if (!ok) this.render(true);
                    }
                });
                grid.appendChild(btn);
            }
            card.appendChild(grid);
            picker.appendChild(card);
            picker.addEventListener('click', (ev) => {
                if (ev.target === picker) {
                    this.cancelPromotion();
                    this.render(true);
                }
            });
            this.boardEl.appendChild(picker);
        }
    }

    global.ChessBoardUI = ChessBoardUI;
    global.playChessSound = playChessSound;
})(typeof window !== 'undefined' ? window : globalThis);
