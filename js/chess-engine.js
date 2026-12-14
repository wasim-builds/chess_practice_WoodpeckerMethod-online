/**
 * Pure JavaScript Chess Rules Engine & Client-Side PGN Parser
 * Supports full FIDE chess rules (en-passant, castling, underpromotion,
 * half-move clock, fullmove counter, check/mate/stalemate detection) and
 * nested PGN variation tree parsing for custom in-browser study.
 */
(function (global) {
    'use strict';

    const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

    const PIECE_MAP = {
        P: { type: 'p', color: 'w' },
        N: { type: 'n', color: 'w' },
        B: { type: 'b', color: 'w' },
        R: { type: 'r', color: 'w' },
        Q: { type: 'q', color: 'w' },
        K: { type: 'k', color: 'w' },
        p: { type: 'p', color: 'b' },
        n: { type: 'n', color: 'b' },
        b: { type: 'b', color: 'b' },
        r: { type: 'r', color: 'b' },
        q: { type: 'q', color: 'b' },
        k: { type: 'k', color: 'b' }
    };

    const NAG_MAP = {
        '$1': '!',
        '$2': '?',
        '$3': '!!',
        '$4': '??',
        '$5': '!?',
        '$6': '?!',
        '$7': '□',
        '$10': '=',
        '$13': '∞',
        '$14': '⩲',
        '$15': '⩱',
        '$16': '±',
        '$17': '∓',
        '$18': '+-',
        '$19': '-+',
        '$22': '⨀',
        '$32': '⟳',
        '$36': '↑',
        '$40': '→',
        '$44': '=∞',
        '$132': '⇆',
        '$140': '∆',
        '$146': 'N'
    };

    class ChessEngine {
        constructor(fen) {
            this.pieceMap = PIECE_MAP;
            this.reset();
            if (fen) {
                this.loadFEN(fen);
            }
        }

        reset() {
            this.board = new Array(64).fill(null);
            this.turn = 'w';
            this.castling = { w: { k: false, q: false }, b: { k: false, q: false } };
            this.ep_square = -1;
            this.half_moves = 0;
            this.move_number = 1;
            this.history = [];
        }

        loadFEN(fen) {
            this.reset();
            if (!fen || typeof fen !== 'string') return false;
            const parts = fen.trim().split(/\s+/);
            if (parts.length < 4) return false;

            let square = 0;
            for (let i = 0; i < parts[0].length; i++) {
                const char = parts[0][i];
                if (char === '/') {
                    continue;
                } else if (/\d/.test(char)) {
                    square += parseInt(char, 10);
                } else {
                    if (square >= 64 || !this.pieceMap[char]) return false;
                    this.board[square] = { ...this.pieceMap[char] };
                    square++;
                }
            }
            if (square !== 64) return false;

            this.turn = parts[1] === 'b' ? 'b' : 'w';

            if (parts[2] && parts[2] !== '-') {
                if (parts[2].includes('K')) this.castling.w.k = true;
                if (parts[2].includes('Q')) this.castling.w.q = true;
                if (parts[2].includes('k')) this.castling.b.k = true;
                if (parts[2].includes('q')) this.castling.b.q = true;
            }

            if (parts[3] && parts[3] !== '-') {
                const ep = this.algebraicToSquare(parts[3]);
                this.ep_square = ep >= 0 && ep < 64 ? ep : -1;
            } else {
                this.ep_square = -1;
            }

            if (parts[4] && !isNaN(parseInt(parts[4], 10))) {
                this.half_moves = Math.max(0, parseInt(parts[4], 10));
            }
            if (parts[5] && !isNaN(parseInt(parts[5], 10))) {
                this.move_number = Math.max(1, parseInt(parts[5], 10));
            }
            return true;
        }

        getFEN() {
            let fen = '';
            for (let rank = 0; rank < 8; rank++) {
                let emptyCount = 0;
                for (let file = 0; file < 8; file++) {
                    const piece = this.board[rank * 8 + file];
                    if (piece) {
                        if (emptyCount > 0) {
                            fen += emptyCount;
                            emptyCount = 0;
                        }
                        fen += piece.color === 'w' ? piece.type.toUpperCase() : piece.type;
                    } else {
                        emptyCount++;
                    }
                }
                if (emptyCount > 0) fen += emptyCount;
                if (rank < 7) fen += '/';
            }
            fen += ` ${this.turn} `;
            let castling = '';
            if (this.castling.w.k) castling += 'K';
            if (this.castling.w.q) castling += 'Q';
            if (this.castling.b.k) castling += 'k';
            if (this.castling.b.q) castling += 'q';
            fen += (castling || '-') + ' ';
            fen += (this.ep_square !== -1 ? this.squareToAlgebraic(this.ep_square) : '-') + ' ';
            fen += `${this.half_moves} ${this.move_number}`;
            return fen;
        }

        clone() {
            const copy = new ChessEngine(this.getFEN());
            return copy;
        }

        algebraicToSquare(str) {
            if (!str || str.length < 2) return -1;
            const file = str.charCodeAt(0) - 97;
            const rank = 8 - parseInt(str[1], 10);
            if (file < 0 || file > 7 || rank < 0 || rank > 7 || isNaN(rank)) return -1;
            return rank * 8 + file;
        }

        squareToAlgebraic(sq) {
            const file = sq % 8;
            const rank = 8 - Math.floor(sq / 8);
            return String.fromCharCode(97 + file) + rank;
        }

        getSquare(file, rank) {
            if (file < 0 || file > 7 || rank < 0 || rank > 7) return -1;
            return rank * 8 + file;
        }

        generateLegalMoves() {
            const moves = [];
            const color = this.turn;

            for (let i = 0; i < 64; i++) {
                const piece = this.board[i];
                if (piece && piece.color === color) {
                    this.generatePseudoLegalMoves(i, piece, moves);
                }
            }

            return moves.filter((move) => {
                this.makeMoveInternal(move);
                const inCheck = this.isKingInCheck(color);
                this.undoMoveInternal();
                return !inCheck;
            });
        }

        generatePseudoLegalMoves(sq, piece, moves) {
            const file = sq % 8;
            const rank = Math.floor(sq / 8);

            const addMove = (targetSq, type = 'normal') => {
                const targetPiece = this.board[targetSq];
                if (!targetPiece || targetPiece.color !== piece.color) {
                    const move = { from: sq, to: targetSq, type };
                    if (piece.type === 'p' && (Math.floor(targetSq / 8) === 0 || Math.floor(targetSq / 8) === 7)) {
                        ['q', 'r', 'b', 'n'].forEach((promo) => {
                            moves.push({ ...move, promotion: promo });
                        });
                    } else {
                        moves.push(move);
                    }
                    return targetPiece ? false : true;
                }
                return false;
            };

            if (piece.type === 'p') {
                const dir = piece.color === 'w' ? -1 : 1;
                const startRank = piece.color === 'w' ? 6 : 1;

                const oneStep = this.getSquare(file, rank + dir);
                if (oneStep !== -1 && !this.board[oneStep]) {
                    addMove(oneStep);
                    if (rank === startRank) {
                        const twoStep = this.getSquare(file, rank + dir * 2);
                        if (twoStep !== -1 && !this.board[twoStep]) {
                            addMove(twoStep);
                        }
                    }
                }
                for (const df of [-1, 1]) {
                    const targetSq = this.getSquare(file + df, rank + dir);
                    if (targetSq !== -1) {
                        if (this.board[targetSq] && this.board[targetSq].color !== piece.color) {
                            addMove(targetSq);
                        } else if (targetSq === this.ep_square) {
                            addMove(targetSq, 'ep');
                        }
                    }
                }
            } else if (piece.type === 'n') {
                const offsets = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
                for (const [df, dr] of offsets) {
                    const tSq = this.getSquare(file + df, rank + dr);
                    if (tSq !== -1) addMove(tSq);
                }
            } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
                const dirs = [];
                if (piece.type !== 'r') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
                if (piece.type !== 'b') dirs.push([0, -1], [0, 1], [-1, 0], [1, 0]);

                for (const [df, dr] of dirs) {
                    let tFile = file + df;
                    let tRank = rank + dr;
                    while (tFile >= 0 && tFile <= 7 && tRank >= 0 && tRank <= 7) {
                        const targetSq = this.getSquare(tFile, tRank);
                        if (!addMove(targetSq)) break;
                        tFile += df;
                        tRank += dr;
                    }
                }
            } else if (piece.type === 'k') {
                const dirs = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
                for (const [df, dr] of dirs) {
                    const tSq = this.getSquare(file + df, rank + dr);
                    if (tSq !== -1) addMove(tSq);
                }

                if (piece.color === 'w' && sq === 60) {
                    if (this.castling.w.k && !this.board[61] && !this.board[62] &&
                        this.board[63] && this.board[63].type === 'r' && this.board[63].color === 'w') {
                        if (!this.isSquareAttacked(60, 'b') && !this.isSquareAttacked(61, 'b') && !this.isSquareAttacked(62, 'b')) {
                            addMove(62, 'castle_k');
                        }
                    }
                    if (this.castling.w.q && !this.board[59] && !this.board[58] && !this.board[57] &&
                        this.board[56] && this.board[56].type === 'r' && this.board[56].color === 'w') {
                        if (!this.isSquareAttacked(60, 'b') && !this.isSquareAttacked(59, 'b') && !this.isSquareAttacked(58, 'b')) {
                            addMove(58, 'castle_q');
                        }
                    }
                } else if (piece.color === 'b' && sq === 4) {
                    if (this.castling.b.k && !this.board[5] && !this.board[6] &&
                        this.board[7] && this.board[7].type === 'r' && this.board[7].color === 'b') {
                        if (!this.isSquareAttacked(4, 'w') && !this.isSquareAttacked(5, 'w') && !this.isSquareAttacked(6, 'w')) {
                            addMove(6, 'castle_k');
                        }
                    }
                    if (this.castling.b.q && !this.board[3] && !this.board[2] && !this.board[1] &&
                        this.board[0] && this.board[0].type === 'r' && this.board[0].color === 'b') {
                        if (!this.isSquareAttacked(4, 'w') && !this.isSquareAttacked(3, 'w') && !this.isSquareAttacked(2, 'w')) {
                            addMove(2, 'castle_q');
                        }
                    }
                }
            }
        }

        isSquareAttacked(sq, byColor) {
            const file = sq % 8;
            const rank = Math.floor(sq / 8);

            const nOffsets = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
            for (const [df, dr] of nOffsets) {
                const tSq = this.getSquare(file + df, rank + dr);
                if (tSq !== -1 && this.board[tSq] && this.board[tSq].color === byColor && this.board[tSq].type === 'n') {
                    return true;
                }
            }

            const kOffsets = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
            for (const [df, dr] of kOffsets) {
                const tSq = this.getSquare(file + df, rank + dr);
                if (tSq !== -1 && this.board[tSq] && this.board[tSq].color === byColor && this.board[tSq].type === 'k') {
                    return true;
                }
            }

            const pDir = byColor === 'w' ? 1 : -1;
            for (const df of [-1, 1]) {
                const tSq = this.getSquare(file + df, rank + pDir);
                if (tSq !== -1 && this.board[tSq] && this.board[tSq].color === byColor && this.board[tSq].type === 'p') {
                    return true;
                }
            }

            const sDirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
            for (const [df, dr] of sDirs) {
                let tFile = file + df;
                let tRank = rank + dr;
                while (tFile >= 0 && tFile <= 7 && tRank >= 0 && tRank <= 7) {
                    const tSq = this.getSquare(tFile, tRank);
                    const p = this.board[tSq];
                    if (p) {
                        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
                        break;
                    }
                    tFile += df;
                    tRank += dr;
                }
            }

            const dDirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
            for (const [df, dr] of dDirs) {
                let tFile = file + df;
                let tRank = rank + dr;
                while (tFile >= 0 && tFile <= 7 && tRank >= 0 && tRank <= 7) {
                    const tSq = this.getSquare(tFile, tRank);
                    const p = this.board[tSq];
                    if (p) {
                        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
                        break;
                    }
                    tFile += df;
                    tRank += dr;
                }
            }

            return false;
        }

        hasBothKings() {
            let hasWhiteKing = false;
            let hasBlackKing = false;
            for (let i = 0; i < 64; i++) {
                const p = this.board[i];
                if (p && p.type === 'k') {
                    if (p.color === 'w') hasWhiteKing = true;
                    else if (p.color === 'b') hasBlackKing = true;
                    if (hasWhiteKing && hasBlackKing) return true;
                }
            }
            return false;
        }

        isKingInCheck(color) {
            let kingSq = -1;
            for (let i = 0; i < 64; i++) {
                if (this.board[i] && this.board[i].color === color && this.board[i].type === 'k') {
                    kingSq = i;
                    break;
                }
            }
            if (kingSq === -1) return false;
            return this.isSquareAttacked(kingSq, color === 'w' ? 'b' : 'w');
        }

        isCheckmate() {
            return this.isKingInCheck(this.turn) && this.generateLegalMoves().length === 0;
        }

        isStalemate() {
            return !this.isKingInCheck(this.turn) && this.generateLegalMoves().length === 0;
        }

        _positionKeyFrom(board, turn, castling, epSquare) {
            let key = '';
            for (let i = 0; i < 64; i++) {
                const p = board[i];
                key += p ? (p.color === 'w' ? p.type.toUpperCase() : p.type) : '.';
            }
            let c = '';
            if (castling.w.k) c += 'K';
            if (castling.w.q) c += 'Q';
            if (castling.b.k) c += 'k';
            if (castling.b.q) c += 'q';
            let ep = '-';
            if (epSquare !== -1) {
                const epFile = epSquare % 8;
                const pawnRank = turn === 'w' ? 3 : 4;
                const leftSq = epFile > 0 ? pawnRank * 8 + (epFile - 1) : -1;
                const rightSq = epFile < 7 ? pawnRank * 8 + (epFile + 1) : -1;
                const hasEpPawn = (leftSq !== -1 && board[leftSq] && board[leftSq].color === turn && board[leftSq].type === 'p') ||
                                  (rightSq !== -1 && board[rightSq] && board[rightSq].color === turn && board[rightSq].type === 'p');
                if (hasEpPawn) ep = String(epSquare);
            }
            return `${key}|${turn}|${c || '-'}|${ep}`;
        }

        getPositionKey() {
            return this._positionKeyFrom(this.board, this.turn, this.castling, this.ep_square);
        }

        isFiftyMoveRule() {
            return this.half_moves >= 100;
        }

        isThreefoldRepetition() {
            const curKey = this.getPositionKey();
            let count = 1;
            for (let i = this.history.length - 1; i >= 0; i--) {
                const st = this.history[i];
                if (this._positionKeyFrom(st.board, st.turn, st.castling, st.ep_square) === curKey) {
                    count++;
                    if (count >= 3) return true;
                }
            }
            return false;
        }

        isInsufficientMaterial() {
            const minors = { w: [], b: [] };
            for (let i = 0; i < 64; i++) {
                const p = this.board[i];
                if (!p || p.type === 'k') continue;
                if (p.type === 'p' || p.type === 'r' || p.type === 'q') return false;
                minors[p.color].push({ type: p.type, sqColor: (Math.floor(i / 8) + (i % 8)) % 2 });
            }
            const totalMinors = minors.w.length + minors.b.length;
            if (totalMinors <= 1) return true;
            if (minors.w.length === 1 && minors.b.length === 1 &&
                minors.w[0].type === 'b' && minors.b[0].type === 'b' &&
                minors.w[0].sqColor === minors.b[0].sqColor) {
                return true;
            }
            return false;
        }

        isDraw() {
            return this.isStalemate() || this.isFiftyMoveRule() || this.isThreefoldRepetition() || this.isInsufficientMaterial();
        }

        makeMoveInternal(move) {
            const state = {
                board: this.board.map((p) => (p ? { ...p } : null)),
                turn: this.turn,
                castling: {
                    w: { ...this.castling.w },
                    b: { ...this.castling.b }
                },
                ep_square: this.ep_square,
                half_moves: this.half_moves,
                move_number: this.move_number
            };
            this.history.push(state);

            const piece = this.board[move.from];
            const isCapture = !!this.board[move.to] || move.type === 'ep';

            this.board[move.to] = piece;
            this.board[move.from] = null;

            if (move.promotion) {
                this.board[move.to] = { type: move.promotion, color: piece.color };
            }

            if (move.type === 'ep') {
                const capSq = piece.color === 'w' ? move.to + 8 : move.to - 8;
                this.board[capSq] = null;
            }

            if (move.type === 'castle_k') {
                const rFrom = move.to + 1;
                const rTo = move.to - 1;
                this.board[rTo] = this.board[rFrom];
                this.board[rFrom] = null;
            } else if (move.type === 'castle_q') {
                const rFrom = move.to - 2;
                const rTo = move.to + 1;
                this.board[rTo] = this.board[rFrom];
                this.board[rFrom] = null;
            }

            this.ep_square = -1;
            if (piece.type === 'p' && Math.abs(move.from - move.to) === 16) {
                this.ep_square = piece.color === 'w' ? move.from - 8 : move.from + 8;
            }

            if (piece.type === 'k') {
                this.castling[piece.color].k = false;
                this.castling[piece.color].q = false;
            }
            // Clear castling rights if a rook moves OR is captured on its home square
            if (move.from === 63 || move.to === 63) this.castling.w.k = false;
            if (move.from === 56 || move.to === 56) this.castling.w.q = false;
            if (move.from === 7 || move.to === 7) this.castling.b.k = false;
            if (move.from === 0 || move.to === 0) this.castling.b.q = false;

            if (piece.type === 'p' || isCapture) {
                this.half_moves = 0;
            } else {
                this.half_moves += 1;
            }

            if (this.turn === 'b') {
                this.move_number += 1;
            }
            this.turn = this.turn === 'w' ? 'b' : 'w';
        }

        undoMoveInternal() {
            if (this.history.length === 0) return false;
            const state = this.history.pop();
            this.board = state.board;
            this.turn = state.turn;
            this.castling = state.castling;
            this.ep_square = state.ep_square;
            this.half_moves = state.half_moves;
            this.move_number = state.move_number;
            return true;
        }

        moveFromUCI(uci) {
            if (!uci || uci.length < 4) return null;
            const from = this.algebraicToSquare(uci.substring(0, 2));
            const to = this.algebraicToSquare(uci.substring(2, 4));
            const promotion = uci.length === 5 ? uci[4].toLowerCase() : undefined;

            const legalMoves = this.generateLegalMoves();
            for (const move of legalMoves) {
                if (move.from === from && move.to === to && move.promotion === promotion) {
                    return move;
                }
            }
            return null;
        }

        moveToUCI(move) {
            let uci = this.squareToAlgebraic(move.from) + this.squareToAlgebraic(move.to);
            if (move.promotion) uci += move.promotion;
            return uci;
        }

        makeMoveUCI(uci) {
            const move = this.moveFromUCI(uci);
            if (move) {
                this.makeMoveInternal(move);
                return move;
            }
            return null;
        }

        moveToSAN(move) {
            if (!move) return '';
            if (move.type === 'castle_k') {
                this.makeMoveInternal(move);
                const check = this.isKingInCheck(this.turn);
                const suffix = check ? (this.generateLegalMoves().length > 0 ? '+' : '#') : '';
                this.undoMoveInternal();
                return 'O-O' + suffix;
            }
            if (move.type === 'castle_q') {
                this.makeMoveInternal(move);
                const check = this.isKingInCheck(this.turn);
                const suffix = check ? (this.generateLegalMoves().length > 0 ? '+' : '#') : '';
                this.undoMoveInternal();
                return 'O-O-O' + suffix;
            }

            const piece = this.board[move.from];
            if (!piece) return this.moveToUCI(move);
            let san = '';
            if (piece.type !== 'p') san += piece.type.toUpperCase();

            const legalMoves = this.generateLegalMoves();
            const ambig = legalMoves.filter((m) =>
                m.from !== move.from &&
                m.to === move.to &&
                this.board[m.from] &&
                this.board[m.from].type === piece.type &&
                this.board[m.from].color === piece.color
            );
            if (ambig.length > 0 && piece.type !== 'p') {
                const ff = move.from % 8;
                const fr = Math.floor(move.from / 8);
                const sameFile = ambig.some((m) => (m.from % 8) === ff);
                const sameRank = ambig.some((m) => Math.floor(m.from / 8) === fr);
                if (!sameFile) san += String.fromCharCode(97 + ff);
                else if (!sameRank) san += (8 - fr).toString();
                else san += this.squareToAlgebraic(move.from);
            }

            const isCapture = !!this.board[move.to] || move.type === 'ep';
            if (piece.type === 'p' && isCapture) san += String.fromCharCode(97 + (move.from % 8));
            if (isCapture) san += 'x';
            san += this.squareToAlgebraic(move.to);
            if (move.promotion) san += '=' + move.promotion.toUpperCase();

            this.makeMoveInternal(move);
            if (this.isKingInCheck(this.turn)) {
                san += this.generateLegalMoves().length > 0 ? '+' : '#';
            }
            this.undoMoveInternal();
            return san;
        }

        moveFromSAN(rawSan) {
            if (!rawSan) return null;
            let san = rawSan.trim().replace(/\s*e\.p\.$/i, '').replace(/[+#!?]+$/g, '');
            const legalMoves = this.generateLegalMoves();

            if (san === 'O-O' || san === '0-0') {
                return legalMoves.find((m) => m.type === 'castle_k') || null;
            }
            if (san === 'O-O-O' || san === '0-0-0') {
                return legalMoves.find((m) => m.type === 'castle_q') || null;
            }

            let promotion;
            const promoMatch = san.match(/=([QRBNqrbn])$/);
            if (promoMatch) {
                promotion = promoMatch[1].toLowerCase();
                san = san.slice(0, -2);
            } else if (/^[a-h][18][QRBNqrbn]$/.test(san) || /^[a-h]x[a-h][18][QRBNqrbn]$/.test(san)) {
                promotion = san.slice(-1).toLowerCase();
                san = san.slice(0, -1);
            }

            let pieceType = 'p';
            if (/^[KQRBN]/.test(san)) {
                pieceType = san[0].toLowerCase();
                san = san.slice(1);
            }

            san = san.replace('x', '');
            if (san.length < 2) return null;

            const destStr = san.slice(-2);
            const destSq = this.algebraicToSquare(destStr);
            if (destSq === -1) return null;

            const disambig = san.slice(0, -2);
            let fromFile = null;
            let fromRank = null;
            for (const ch of disambig) {
                if (ch >= 'a' && ch <= 'h') fromFile = ch.charCodeAt(0) - 97;
                else if (ch >= '1' && ch <= '8') fromRank = 8 - parseInt(ch, 10);
            }

            for (const m of legalMoves) {
                const p = this.board[m.from];
                if (!p || p.type !== pieceType) continue;
                if (m.to !== destSq) continue;
                if ((promotion || undefined) !== (m.promotion || undefined)) continue;
                if (fromFile !== null && (m.from % 8) !== fromFile) continue;
                if (fromRank !== null && Math.floor(m.from / 8) !== fromRank) continue;
                return m;
            }
            return null;
        }
    }

    // ==========================================
    // CLIENT-SIDE PGN PARSER (Custom .pgn Drop)
    // ==========================================

    function cleanPGNComment(raw) {
        if (!raw) return { text: '', arrows: [], squares: [] };
        const arrows = [];
        const squares = [];

        let cleaned = raw.replace(/\[%cal\s+([^\]]+)\]/gi, (_, list) => {
            list.split(',').forEach((tok) => {
                const t = tok.trim();
                if (t.length >= 5) arrows.push(t);
            });
            return '';
        });

        cleaned = cleaned.replace(/\[%csl\s+([^\]]+)\]/gi, (_, list) => {
            list.split(',').forEach((tok) => {
                const t = tok.trim();
                if (t.length >= 3) squares.push(t);
            });
            return '';
        });

        cleaned = cleaned
            .replace(/\[%(?:evp|emt|clk|eval|c_effect|mdl|t|book)[^\]]*\]/gi, '')
            .replace(/@@HeaderStart@@(.*?)@@HeaderEnd@@/gs, '$1 — ')
            .replace(/@@StartBlockQuote@@/g, '“')
            .replace(/@@EndBlockQuote@@/g, '”')
            .replace(/@@[A-Za-z]+@@/g, '')
            .replace(/\s+/g, ' ')
            .trim();

        return { text: cleaned, arrows, squares };
    }

    function tokenizeMovetext(movetext) {
        const tokens = [];
        let i = 0;
        const len = movetext.length;
        while (i < len) {
            const ch = movetext[i];
            if (/\s/.test(ch)) {
                i++;
                continue;
            }
            if (ch === '{') {
                const end = movetext.indexOf('}', i + 1);
                const val = end === -1 ? movetext.slice(i + 1) : movetext.slice(i + 1, end);
                tokens.push({ type: 'comment', value: val });
                i = end === -1 ? len : end + 1;
            } else if (ch === ';') {
                const end = movetext.indexOf('\n', i + 1);
                const val = end === -1 ? movetext.slice(i + 1) : movetext.slice(i + 1, end);
                tokens.push({ type: 'comment', value: val });
                i = end === -1 ? len : end + 1;
            } else if (ch === '(') {
                tokens.push({ type: 'var_start' });
                i++;
            } else if (ch === ')') {
                tokens.push({ type: 'var_end' });
                i++;
            } else if (ch === '$') {
                let j = i + 1;
                while (j < len && /\d/.test(movetext[j])) j++;
                tokens.push({ type: 'nag', value: movetext.slice(i, j) });
                i = j;
            } else {
                let j = i;
                while (j < len && !/[\s{}()]/.test(movetext[j])) j++;
                const word = movetext.slice(i, j);
                if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(word)) {
                    tokens.push({ type: 'result', value: word });
                } else if (/^\d+\.+$/.test(word)) {
                    // move number token, skip
                } else {
                    const stripped = word.replace(/^\d+\.+/, '');
                    if (stripped) {
                        const nagSplit = stripped.match(/^([^\$]+?)(\$\d+)$/);
                        if (nagSplit) {
                            tokens.push({ type: 'move', value: nagSplit[1] });
                            tokens.push({ type: 'nag', value: nagSplit[2] });
                        } else {
                            tokens.push({ type: 'move', value: stripped });
                        }
                    }
                }
                i = j;
            }
        }
        return tokens;
    }

    function splitPgnGames(normalized) {
        const lines = normalized.split('\n');
        const games = [];
        let cur = [];
        let seenMovetext = false;
        for (const line of lines) {
            const isTag = /^\s*\[[A-Za-z0-9_]+\s+"[^"]*"\]\s*$/.test(line);
            if (isTag && seenMovetext) {
                games.push(cur.join('\n'));
                cur = [line];
                seenMovetext = false;
                continue;
            }
            if (!isTag && line.trim() !== '') {
                seenMovetext = true;
            }
            cur.push(line);
        }
        if (cur.length > 0) games.push(cur.join('\n'));
        return games;
    }

    function parsePGN(pgnText) {
        const normalized = pgnText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        const rawGames = splitPgnGames(normalized);
        const entries = [];
        let idCounter = 1;

        for (const chunk of rawGames) {
            const trimmed = chunk.trim();
            if (!trimmed) continue;

            const headers = {};
            const lines = trimmed.split('\n');
            let bodyStart = 0;
            for (let k = 0; k < lines.length; k++) {
                const m = lines[k].match(/^\[([A-Za-z0-9_]+)\s+"(.*)"\]\s*$/);
                if (m) {
                    headers[m[1]] = m[2];
                    bodyStart = k + 1;
                } else if (lines[k].trim() === '') {
                    bodyStart = k + 1;
                } else {
                    break;
                }
            }

            const movetext = lines.slice(bodyStart).join(' ').trim();
            const fen = headers.FEN || STARTING_FEN;
            const engine = new ChessEngine();
            if (!engine.loadFEN(fen)) continue;

            const tokens = tokenizeMovetext(movetext);
            let rootIntro = '';
            const rootArrows = [];
            const rootSquares = [];

            function parseBranch(startIdx, branchEngine) {
                const nodes = [];
                let idx = startIdx;
                while (idx < tokens.length) {
                    const tok = tokens[idx];
                    if (tok.type === 'var_end' || tok.type === 'result') {
                        return { nodes, nextIdx: tok.type === 'var_end' ? idx + 1 : idx + 1 };
                    }
                    if (tok.type === 'comment') {
                        const parsed = cleanPGNComment(tok.value);
                        if (nodes.length > 0) {
                            const last = nodes[nodes.length - 1];
                            if (parsed.text) last.c = last.c ? `${last.c} ${parsed.text}` : parsed.text;
                            if (parsed.arrows.length) last.a = (last.a || []).concat(parsed.arrows);
                            if (parsed.squares.length) last.sq = (last.sq || []).concat(parsed.squares);
                        } else if (startIdx === 0) {
                            if (parsed.text) rootIntro = rootIntro ? `${rootIntro} ${parsed.text}` : parsed.text;
                            if (parsed.arrows.length) rootArrows.push(...parsed.arrows);
                            if (parsed.squares.length) rootSquares.push(...parsed.squares);
                        }
                        idx++;
                    } else if (tok.type === 'nag') {
                        if (nodes.length > 0 && NAG_MAP[tok.value]) {
                            const last = nodes[nodes.length - 1];
                            last.n = last.n || [];
                            last.n.push(NAG_MAP[tok.value]);
                        }
                        idx++;
                    } else if (tok.type === 'var_start') {
                        if (nodes.length > 0) {
                            // Variation branches off BEFORE the last move played
                            branchEngine.undoMoveInternal();
                            const varEngine = branchEngine.clone();
                            const res = parseBranch(idx + 1, varEngine);
                            // Re-apply the last move
                            const lastNode = nodes[nodes.length - 1];
                            branchEngine.makeMoveUCI(lastNode.u);
                            if (res.nodes.length > 0) {
                                lastNode.v = lastNode.v || [];
                                lastNode.v.push(res.nodes);
                            }
                            idx = res.nextIdx;
                        } else {
                            // Root-level variation before move 1 — capture any commentary into intro
                            const varEngine = branchEngine.clone();
                            const res = parseBranch(idx + 1, varEngine);
                            const varComments = res.nodes.map((n) => (n.c ? `${n.s}: ${n.c}` : n.s)).join(' ');
                            if (startIdx === 0 && varComments) {
                                rootIntro = rootIntro ? `${rootIntro} (${varComments})` : varComments;
                            }
                            idx = res.nextIdx;
                        }
                    } else if (tok.type === 'move') {
                        // Extract inline trailing !/? NAGs attached to move token
                        const nagMatch = tok.value.match(/([!?]+)$/);
                        const moveClean = tok.value.replace(/[!?]+$/, '');
                        const moveObj = branchEngine.moveFromSAN(moveClean);
                        if (!moveObj) {
                            // Skip invalid token gracefully without corrupting board
                            idx++;
                            continue;
                        }
                        const san = branchEngine.moveToSAN(moveObj);
                        const uci = branchEngine.moveToUCI(moveObj);
                        branchEngine.makeMoveInternal(moveObj);
                        const node = { u: uci, s: san };
                        if (nagMatch) node.n = [nagMatch[1]];
                        nodes.push(node);
                        idx++;
                    } else {
                        idx++;
                    }
                }
                return { nodes, nextIdx: idx };
            }

            const { nodes: tree } = parseBranch(0, engine);
            const solution = tree.map((n) => n.u);
            const white = headers.White && headers.White !== '?' ? headers.White : '';
            const black = headers.Black && headers.Black !== '?' ? headers.Black : '';
            const event = headers.Event && headers.Event !== '?' ? headers.Event : '';
            const title = event && !/^[\d/.\-]+$/.test(event)
                ? (white && black ? `${event}: ${white} – ${black}` : event)
                : (white && black ? `${white} – ${black}` : white || black || `Entry ${idCounter}`);

            const isStart = fen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR');
            const entryType = solution.length === 0 ? 'position' : (isStart ? 'game' : 'puzzle');

            const entry = {
                id: idCounter++,
                fen,
                solution,
                category: title,
                annotator: headers.Annotator || '',
                type: entryType
            };
            if (headers.ECO) entry.eco = headers.ECO;
            if (headers.Result && headers.Result !== '*') entry.result = headers.Result;
            if (rootIntro) entry.intro = rootIntro;
            if (rootArrows.length) entry.rootArrows = rootArrows;
            if (rootSquares.length) entry.rootSquares = rootSquares;
            if (tree.some((n) => n.c || n.v || n.n || n.a || n.sq)) {
                entry.tree = tree;
            }
            entries.push(entry);
        }
        return entries;
    }

    global.ChessEngine = ChessEngine;
    global.PGNParser = { parsePGN, cleanPGNComment, NAG_MAP };
    global.CHESS_STARTING_FEN = STARTING_FEN;
})(typeof window !== 'undefined' ? window : globalThis);
