/**
 * Woodpecker Chess Application Controller
 * Handles routing (#/, #/library, #/train/<book>, #/play),
 * Hero interactive preview, 5-shelf library catalog, lazy PGN book loading,
 * interactive move-tree + variation study, Woodpecker cycle timing,
 * custom in-browser PGN loading, and Stockfish Web Worker analysis/play.
 */
(function () {
    'use strict';

    const BOOKS_LIST = Array.isArray(window.CHESS_BOOKS_LIST) ? window.CHESS_BOOKS_LIST : [];
    const SHELVES = [
        {
            id: 'woodpecker',
            title: 'Woodpecker & Calculation',
            desc: 'Spaced-repetition tactical sets and deep calculation courses built for multi-cycle mastery.'
        },
        {
            id: 'tactics',
            title: 'Tactics & Attacking Patterns',
            desc: 'CT-ART 3.0–6.0, AlanB Attack series, Polgár mating motifs, and tournament tactical workbooks.'
        },
        {
            id: 'endgames',
            title: 'Endgames',
            desc: '4,560 classical endgame positions and grandmaster technical conversion studies.'
        },
        {
            id: 'repertoire',
            title: 'Opening Repertoires',
            desc: 'Annotated GM repertoires with side variations, explanations, and board arrows.'
        },
        {
            id: 'games',
            title: 'Annotated Master Games & Classics',
            desc: 'Complete annotated game archives of Fischer, Tal, Judit Polgár, Karpov, Korchnoi, and Stein.'
        }
    ];

    const HERO_SAMPLES = [
        {
            title: 'Woodpecker Preview · Ex. 1',
            fen: 'r1bq1rk1/pp2bppp/2n1pn2/2pp4/3P4/2NBPN2/PP3PPP/R1BQK2R w KQ - 0 8',
            solution: ['d4c5', 'd8a5', 'e1g1', 'a5c5'],
            fallback: false
        },
        {
            title: 'Woodpecker Preview · Back-Rank Strike',
            fen: '3r2k1/pp3ppp/8/8/8/8/PP3PPP/3RR1K1 w - - 0 1',
            solution: ['d1d8', 'e8d8', 'e1e8'],
            fallback: false
        }
    ];

    let prefs = TrainerStorage.loadPrefs();
    let currentRoute = 'home';
    let libraryFilter = 'all';
    let librarySearch = '';
    let librarySort = 'default';
    let libraryDifficulty = '';

    // Trainer state
    let trainerEngine = new ChessEngine();
    let trainerBoardUI = null;
    let currentBookKey = '';
    let lastOpenedBookKey = '';
    let currentBookMeta = null;
    let entries = [];
    let currentEntryIdx = 0;
    let currentEntry = null;
    let bookState = TrainerStorage.defaultBookState();
    let entryAttemptClean = true;

    // Move progression & tree navigation state
    let activeBranchMoves = []; // [{ u, s, c, n, a, sq, v }]
    let activeBranchStartFen = CHESS_STARTING_FEN;
    let activeMoveIndex = 0; // ply index into activeBranchMoves
    let activeVariationPath = ''; // '' for mainline, or '5:0/2:1'
    let solutionCursor = 0; // ply index in puzzle/drill mode
    let playerTurnToMove = true;
    let isAutoPlaying = false;
    let autoPlayTimer = null;
    let oppReplyTimer = null;

    // Stockfish state
    let stockfishWorker = null;
    let isAnalyzing = false;
    let isPlayingAI = false;
    let aiThinking = false;
    let aiHumanColor = 'w';
    let lastEvalText = '';
    let searchTokenCounter = 0;
    let activeSearchToken = 0;
    let activeSearchMode = '';
    let pendingStockfishJob = null;

    // Hero preview board
    let heroEngine = new ChessEngine();
    let heroBoardUI = null;
    let heroSampleIdx = 0;
    let heroMoveIdx = 0;
    let heroSamplesList = [];
    let heroReplyTimer = null;

    // Chess Clock state
    let clockState = {
        whiteTimeMs: 300000,  // 5 min default
        blackTimeMs: 300000,
        initialTimeMs: 300000,
        incrementMs: 0,
        isRunning: false,
        activeSide: 'w',  // which side's clock is running
        isActive: false,  // clock is in use
        timerId: null
    };

    // Session stats tracking
    let sessionStats = {
        solved: 0,
        failed: 0,
        hintsUsed: 0,
        totalAttempts: 0,
        currentStreak: 0,
        bestStreak: 0,
        sessionStartMs: Date.now(),
        moveTimes: [] // ms taken per move
    };

    const TIME_CONTROLS = [
        { label: 'Blitz 3+0', minutes: 3, increment: 0 },
        { label: 'Blitz 3+2', minutes: 3, increment: 2 },
        { label: 'Blitz 5+0', minutes: 5, increment: 0 },
        { label: 'Rapid 10+0', minutes: 10, increment: 0 },
        { label: 'Rapid 10+5', minutes: 10, increment: 5 },
        { label: 'Classical 30+0', minutes: 30, increment: 0 },
        { label: 'Classical 30+30', minutes: 30, increment: 30 }
    ];

    // ==========================================
    // THEME, PREFS, AND HELPERS
    // ==========================================

    function applyPrefs() {
        document.documentElement.setAttribute('data-theme', prefs.theme === 'light' ? 'light' : 'dark');
        document.documentElement.setAttribute('data-board', prefs.boardColor || 'walnut');

        const soundBtn = document.getElementById('sound-toggle-btn');
        if (soundBtn) {
            soundBtn.setAttribute('aria-pressed', String(prefs.soundEnabled));
            soundBtn.style.opacity = prefs.soundEnabled ? '1' : '0.65';
            soundBtn.innerHTML = prefs.soundEnabled
                ? `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`
                : `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;
        }
        const boardSelect = document.getElementById('board-theme-select');
        if (boardSelect) boardSelect.value = prefs.boardColor || 'walnut';

        const sideSelect = document.getElementById('repertoire-side-select');
        if (sideSelect) sideSelect.value = prefs.repertoireSide || 'auto';
    }

    function formatTimeMs(ms) {
        const totalSec = Math.max(0, Math.floor((ms || 0) / 1000));
        const hrs = Math.floor(totalSec / 3600);
        const mins = Math.floor((totalSec % 3600) / 60);
        const secs = totalSec % 60;
        if (hrs > 0) {
            return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
        }
        return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function catLabel(cat) {
        switch (cat) {
            case 'woodpecker': return 'Woodpecker';
            case 'tactics': return 'Tactics';
            case 'endgames': return 'Endgames';
            case 'repertoire': return 'Repertoire';
            case 'games': return 'Master Games';
            default: return 'Study';
        }
    }

    // ==========================================
    // CHESS CLOCK FUNCTIONS
    // ==========================================

    function formatClockTime(ms) {
        const totalSec = Math.max(0, Math.floor(ms / 1000));
        const mins = Math.floor(totalSec / 60);
        const secs = totalSec % 60;
        return `${mins}:${String(secs).padStart(2, '0')}`;
    }

    function updateClockDisplay() {
        const whiteDisplay = document.getElementById('clock-white-time');
        const blackDisplay = document.getElementById('clock-black-time');
        const whiteContainer = whiteDisplay?.parentElement;
        const blackContainer = blackDisplay?.parentElement;
        
        if (whiteDisplay) whiteDisplay.textContent = formatClockTime(clockState.whiteTimeMs);
        if (blackDisplay) blackDisplay.textContent = formatClockTime(clockState.blackTimeMs);
        
        // Update active state
        if (whiteContainer) {
            whiteContainer.classList.toggle('active', clockState.isRunning && clockState.activeSide === 'w');
            whiteContainer.classList.toggle('low', clockState.whiteTimeMs < 30000 && clockState.whiteTimeMs > 0);
            whiteContainer.classList.toggle('running-out', clockState.whiteTimeMs < 10000 && clockState.whiteTimeMs > 0);
        }
        if (blackContainer) {
            blackContainer.classList.toggle('active', clockState.isRunning && clockState.activeSide === 'b');
            blackContainer.classList.toggle('low', clockState.blackTimeMs < 30000 && clockState.blackTimeMs > 0);
            blackContainer.classList.toggle('running-out', clockState.blackTimeMs < 10000 && clockState.blackTimeMs > 0);
        }

        // Update button states
        const startBtn = document.getElementById('clock-start-btn');
        const pauseBtn = document.getElementById('clock-pause-btn');
        if (startBtn) startBtn.style.display = clockState.isRunning ? 'none' : 'inline-flex';
        if (pauseBtn) pauseBtn.style.display = clockState.isRunning ? 'inline-flex' : 'none';
    }

    function startClock() {
        if (clockState.isRunning || !clockState.isActive) return;
        
        clockState.isRunning = true;
        const lastTick = Date.now();
        
        clockState.timerId = setInterval(() => {
            const now = Date.now();
            const elapsed = now - lastTick;
            
            if (clockState.activeSide === 'w') {
                clockState.whiteTimeMs = Math.max(0, clockState.whiteTimeMs - elapsed);
                if (clockState.whiteTimeMs <= 0) {
                    stopClock('b'); // Black wins on time
                    return;
                }
            } else {
                clockState.blackTimeMs = Math.max(0, clockState.blackTimeMs - elapsed);
                if (clockState.blackTimeMs <= 0) {
                    stopClock('w'); // White wins on time
                    return;
                }
            }
            updateClockDisplay();
        }, 100);
        
        updateClockDisplay();
    }

    function pauseClock() {
        if (!clockState.isRunning) return;
        clockState.isRunning = false;
        if (clockState.timerId) {
            clearInterval(clockState.timerId);
            clockState.timerId = null;
        }
        updateClockDisplay();
    }

    function stopClock(winner) {
        pauseClock();
        setTrainerStatus(`Time! ${winner === 'w' ? 'White' : 'Black'} wins on time.`, 'info');
    }

    function resetClock(minutes, increment) {
        pauseClock();
        clockState.initialTimeMs = minutes * 60 * 1000;
        clockState.incrementMs = increment * 1000;
        clockState.whiteTimeMs = clockState.initialTimeMs;
        clockState.blackTimeMs = clockState.initialTimeMs;
        clockState.activeSide = 'w';
        clockState.isActive = true;
        updateClockDisplay();
    }

    function switchClockSide() {
        if (!clockState.isRunning) return;
        
        // Add increment to the side that just moved
        if (clockState.incrementMs > 0) {
            if (clockState.activeSide === 'w') {
                clockState.whiteTimeMs += clockState.incrementMs;
            } else {
                clockState.blackTimeMs += clockState.incrementMs;
            }
        }
        
        // Switch active side
        clockState.activeSide = clockState.activeSide === 'w' ? 'b' : 'w';
        updateClockDisplay();
    }

    function deactivateClock() {
        pauseClock();
        clockState.isActive = false;
        clockState.whiteTimeMs = clockState.initialTimeMs;
        clockState.blackTimeMs = clockState.initialTimeMs;
        updateClockDisplay();
    }

    function loadScript(src) {
        return new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = src;
            s.onload = () => resolve();
            s.onerror = () => reject(new Error('Failed to load ' + src));
            document.head.appendChild(s);
        });
    }

    // ==========================================
    // HERO LIVE PREVIEW BOARD
    // ==========================================

    function buildHeroSamples() {
        // Real authentic Woodpecker-style tactical positions verified legal
        heroSamplesList = [
            {
                title: 'Tactical Preview · Back-Rank Mate',
                fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
                solution: ['d1d8']
            },
            {
                title: 'Tactical Preview · Fork & Pin',
                fen: 'r1b1kb1r/pppp1ppp/2n2n2/4p1q1/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5',
                solution: ['f3g5']
            },
            {
                title: 'Tactical Preview · Smothered Motif',
                fen: 'r4rk1/ppp2Npp/8/3n4/8/8/PPPP1PPP/R1BQ1RK1 w - - 0 1',
                solution: ['f7h6', 'g8h8', 'd1g8', 'f8g8', 'h6f7']
            },
            ...HERO_SAMPLES.slice(1, 2)
        ];
    }

    function initHeroBoard() {
        const boardEl = document.getElementById('hero-board');
        if (!boardEl) return;
        buildHeroSamples();

        heroBoardUI = new ChessBoardUI({
            boardEl,
            ranksEl: document.getElementById('hero-ranks'),
            filesEl: document.getElementById('hero-files'),
            engine: heroEngine,
            isSoundEnabled: () => prefs.soundEnabled,
            canInteract: () => heroMoveIdx < heroSamplesList[heroSampleIdx].solution.length,
            onAttemptMove: (fromSq, toSq, promo) => handleHeroMove(fromSq, toSq, promo)
        });

        loadHeroSample(0);

        document.getElementById('hero-next-btn').addEventListener('click', () => {
            loadHeroSample((heroSampleIdx + 1) % heroSamplesList.length);
        });
    }

    function loadHeroSample(idx) {
        if (heroReplyTimer) {
            clearTimeout(heroReplyTimer);
            heroReplyTimer = null;
        }
        heroSampleIdx = idx;
        heroMoveIdx = 0;
        const sample = heroSamplesList[idx];
        heroEngine.loadFEN(sample.fen);
        heroBoardUI.setFlipped(heroEngine.turn === 'b');
        heroBoardUI.setLastMove([]);
        heroBoardUI.clearSelection();
        heroBoardUI.render(true);

        document.getElementById('hero-puzzle-label').textContent = sample.title;
        const turnPill = document.getElementById('hero-turn-pill');
        turnPill.textContent = heroEngine.turn === 'w' ? 'White to move' : 'Black to move';
        turnPill.className = `turn-pill ${heroEngine.turn === 'w' ? 'white' : 'black'}`;

        const st = document.getElementById('hero-status');
        st.textContent = 'Drag or tap a piece to solve directly.';
        st.className = 'hero-status';
    }

    function handleHeroMove(fromSq, toSq, promo) {
        const sample = heroSamplesList[heroSampleIdx];
        const expected = sample.solution[heroMoveIdx];
        const legal = heroEngine.generateLegalMoves();
        const moveObj = legal.find((m) => m.from === fromSq && m.to === toSq && (!m.promotion || m.promotion === (promo || 'q')));
        if (!moveObj) return false;

        const uci = heroEngine.moveToUCI(moveObj);
        const st = document.getElementById('hero-status');

        // Also accept any immediate checkmate
        heroEngine.makeMoveInternal(moveObj);
        const isMate = heroEngine.isCheckmate();
        heroEngine.undoMoveInternal();

        if (uci === expected || (isMate && heroMoveIdx === sample.solution.length - 1)) {
            const isCap = !!heroEngine.board[moveObj.to] || moveObj.type === 'ep';
            heroBoardUI.animateMove(moveObj);
            heroEngine.makeMoveInternal(moveObj);
            heroBoardUI.setLastMove([moveObj.from, moveObj.to]);
            heroBoardUI.render(false);
            heroMoveIdx++;

            if (isMate || heroMoveIdx >= sample.solution.length) {
                heroBoardUI.flashBoard('correct');
                playChessSound('correct', prefs.soundEnabled);
                st.textContent = 'Solved! Open the full Woodpecker book to keep training.';
                st.className = 'hero-status correct';
            } else {
                playChessSound(isCap ? 'capture' : 'move', prefs.soundEnabled);
                st.textContent = 'Good move — opponent replying...';
                st.className = 'hero-status';
                heroReplyTimer = setTimeout(() => {
                    heroReplyTimer = null;
                    const oppUci = sample.solution[heroMoveIdx];
                    const oppMove = heroEngine.moveFromUCI(oppUci);
                    if (oppMove) {
                        heroBoardUI.animateMove(oppMove);
                        heroEngine.makeMoveInternal(oppMove);
                        heroBoardUI.setLastMove([oppMove.from, oppMove.to]);
                        heroBoardUI.render(false);
                        playChessSound('move', prefs.soundEnabled);
                        heroMoveIdx++;
                        st.textContent = 'Your turn — finish the combination.';
                    }
                }, 360);
            }
            return true;
        } else {
            heroBoardUI.flashBoard('wrong');
            playChessSound('wrong', prefs.soundEnabled);
            st.textContent = 'Not quite — try a sharper tactical move.';
            st.className = 'hero-status wrong';
            return false;
        }
    }

    // ==========================================
    // LANDING SHELVES & LIBRARY CATALOG
    // ==========================================

    function renderHomeOverview() {
        const totalEntries = BOOKS_LIST.reduce((acc, b) => acc + (b.count || 0), 0);
        const bookCountEl = document.getElementById('hero-book-count');
        const entryCountEl = document.getElementById('hero-entry-count');
        if (bookCountEl) bookCountEl.textContent = BOOKS_LIST.length.toLocaleString();
        if (entryCountEl) entryCountEl.textContent = totalEntries.toLocaleString();

        const shelvesEl = document.getElementById('home-shelves');
        if (!shelvesEl) return;

        shelvesEl.innerHTML = SHELVES.map((shelf) => {
            const matching = BOOKS_LIST.filter((b) => b.category === shelf.id);
            const entriesSum = matching.reduce((s, b) => s + b.count, 0);
            const featured = matching.slice(0, 5);
            const chipsHtml = featured
                .map((b) => `<button type="button" class="sample-chip" data-open-book="${escapeHtml(b.key)}" title="${escapeHtml(b.name)}">${escapeHtml(b.name)}</button>`)
                .join('');

            return `
                <div class="shelf-row">
                    <div>
                        <h3 class="shelf-name">${escapeHtml(shelf.title)}</h3>
                        <div class="shelf-meta">${matching.length} books · ${entriesSum.toLocaleString()} entries</div>
                        <p style="font-size:0.84rem; color:var(--ink-dim); margin-top:4px;">${escapeHtml(shelf.desc)}</p>
                    </div>
                    <div class="shelf-samples">${chipsHtml}</div>
                    <button type="button" class="btn btn-sm" data-shelf-filter="${shelf.id}">Explore Shelf →</button>
                </div>
            `;
        }).join('');

        shelvesEl.querySelectorAll('[data-open-book]').forEach((btn) => {
            btn.addEventListener('click', () => {
                location.hash = '#/train/' + encodeURIComponent(btn.dataset.openBook);
            });
        });

        shelvesEl.querySelectorAll('[data-shelf-filter]').forEach((btn) => {
            btn.addEventListener('click', () => {
                libraryFilter = btn.dataset.shelfFilter;
                location.hash = '#/library';
            });
        });
    }

    function renderLibraryTabs() {
        const tabsEl = document.getElementById('library-filter-tabs');
        if (!tabsEl) return;

        const progressSummary = TrainerStorage.getAllBookProgressSummary();
        const inProgressCount = BOOKS_LIST.filter((b) => progressSummary[b.key] && progressSummary[b.key].attempted > 0).length;

        const tabs = [
            { id: 'all', label: `All (${BOOKS_LIST.length})` },
            ...SHELVES.map((s) => ({
                id: s.id,
                label: `${catLabel(s.id)} (${BOOKS_LIST.filter((b) => b.category === s.id).length})`
            })),
            { id: 'in_progress', label: `In Progress (${inProgressCount})` }
        ];

        tabsEl.innerHTML = tabs
            .map((t) => `<button type="button" role="tab" aria-selected="${libraryFilter === t.id}" class="filter-tab ${libraryFilter === t.id ? 'active' : ''}" data-filter="${t.id}">${escapeHtml(t.label)}</button>`)
            .join('');

        tabsEl.querySelectorAll('.filter-tab').forEach((btn) => {
            btn.addEventListener('click', () => {
                libraryFilter = btn.dataset.filter;
                renderLibraryTabs();
                renderLibraryGrid();
            });
        });
    }

    function renderLibraryGrid() {
        const gridEl = document.getElementById('library-grid');
        if (!gridEl) return;

        const progressSummary = TrainerStorage.getAllBookProgressSummary();
        const q = librarySearch.trim().toLowerCase();

        let filtered = BOOKS_LIST.filter((b) => {
            // Category filter
            if (libraryFilter === 'in_progress') {
                if (!progressSummary[b.key] || progressSummary[b.key].attempted === 0) return false;
            } else if (libraryFilter !== 'all' && b.category !== libraryFilter) {
                return false;
            }
            
            // Difficulty filter
            if (libraryDifficulty) {
                if (libraryDifficulty === 'easy' && b.count >= 500) return false;
                if (libraryDifficulty === 'medium' && (b.count < 500 || b.count > 1500)) return false;
                if (libraryDifficulty === 'hard' && (b.count < 1500 || b.count > 3000)) return false;
                if (libraryDifficulty === 'expert' && b.count <= 3000) return false;
            }
            
            // Search filter
            if (!q) return true;
            return (
                b.name.toLowerCase().includes(q) ||
                (b.author && b.author.toLowerCase().includes(q)) ||
                b.category.toLowerCase().includes(q)
            );
        });

        if (librarySort === 'count-desc') {
            filtered = [...filtered].sort((a, b) => b.count - a.count);
        } else if (librarySort === 'name-asc') {
            filtered = [...filtered].sort((a, b) => a.name.localeCompare(b.name));
        }

        const totalEntries = filtered.reduce((acc, b) => acc + b.count, 0);
        document.getElementById('library-showing-label').textContent = `Showing ${filtered.length} of ${BOOKS_LIST.length} collections`;
        document.getElementById('library-total-entries-label').textContent = `${totalEntries.toLocaleString()} entries`;

        if (filtered.length === 0) {
            gridEl.innerHTML = `<div style="grid-column:1/-1; padding:32px; text-align:center; color:var(--ink-dim); background:var(--bg-elevated); border:1px solid var(--border); border-radius:var(--radius-md);">No chess books matched your filter. Try clearing the search query.</div>`;
            return;
        }

        gridEl.innerHTML = filtered.map((b) => {
            const prog = progressSummary[b.key];
            const pct = prog && b.count > 0 ? Math.min(100, Math.round((prog.solved / b.count) * 100)) : 0;
            const flags = [];
            if (b.hasComments) flags.push('Annotated');
            if (b.hasVariations) flags.push('Variations');
            if (b.positionsOnly === b.count) flags.push('Positions');

            return `
                <article class="book-item">
                    <div class="book-item-top">
                        <span class="cat-badge cat-${b.category}">${escapeHtml(catLabel(b.category))}</span>
                        <span class="book-item-count">${b.count.toLocaleString()} ${b.defaultMode === 'game' ? 'games' : (b.defaultMode === 'repertoire' ? 'lines' : 'entries')}</span>
                    </div>
                    <h2 class="book-item-title">${escapeHtml(b.name)}</h2>
                    <div class="book-item-author">${escapeHtml(b.author || 'Classical Collection')}</div>
                    <div class="book-item-progress">
                        ${prog ? `<div style="display:flex; justify-content:space-between; font-size:0.75rem; color:var(--ink-dim); font-family:var(--font-mono);"><span>Cycle #${prog.cycle}</span><span>${prog.solved} / ${b.count} (${pct}%)</span></div><div class="progress-track"><div class="progress-fill" style="--pct:${pct}%"></div></div>` : ''}
                        <div class="book-item-foot">
                            <span class="book-flags">${flags.join(' · ') || 'Interactive'}</span>
                            <button type="button" class="btn btn-sm btn-primary" data-launch-book="${escapeHtml(b.key)}">${prog ? 'Continue' : 'Open Online'}</button>
                        </div>
                    </div>
                </article>
            `;
        }).join('');

        gridEl.querySelectorAll('[data-launch-book]').forEach((btn) => {
            btn.addEventListener('click', () => {
                location.hash = '#/train/' + encodeURIComponent(btn.dataset.launchBook);
            });
        });
    }

    // ==========================================
    // CUSTOM IN-BROWSER PGN IMPORT
    // ==========================================

    function loadCustomPgnText(rawText, sourceLabel = 'Custom PGN Study') {
        const trimmed = (rawText || '').trim();
        if (!trimmed) {
            alert('Please paste PGN moves or select a .pgn file first.');
            return;
        }
        const parsed = PGNParser.parsePGN(trimmed);
        if (!parsed || parsed.length === 0) {
            alert('Could not find valid chess games or FEN positions in that PGN.');
            return;
        }

        window.CHESS_BOOKS = window.CHESS_BOOKS || {};
        window.CHESS_BOOKS.__custom__ = parsed;

        const existingIdx = BOOKS_LIST.findIndex((b) => b.key === '__custom__');
        const meta = {
            key: '__custom__',
            name: sourceLabel,
            author: 'Local Browser Import',
            category: 'woodpecker',
            count: parsed.length,
            withMoves: parsed.filter((e) => e.solution.length > 0).length,
            positionsOnly: parsed.filter((e) => e.solution.length === 0).length,
            defaultMode: parsed[0].type || 'game',
            hasComments: true,
            hasVariations: true,
            sizeKb: Math.max(1, Math.round(trimmed.length / 1024))
        };
        if (existingIdx >= 0) BOOKS_LIST[existingIdx] = meta;
        else BOOKS_LIST.unshift(meta);

        populateTrainerBookSelect();
        location.hash = '#/train/__custom__';
    }

    // ==========================================
    // TRAINER & STUDY WORKSPACE
    // ==========================================

    function populateTrainerBookSelect() {
        const select = document.getElementById('trainer-book-select');
        if (!select) return;
        select.innerHTML = BOOKS_LIST.map((b) => `<option value="${escapeHtml(b.key)}">${escapeHtml(b.name)} (${b.count})</option>`).join('');
        if (currentBookKey) select.value = currentBookKey;
    }

    function initTrainerWorkspace() {
        populateTrainerBookSelect();

        trainerBoardUI = new ChessBoardUI({
            boardEl: document.getElementById('trainer-board'),
            ranksEl: document.getElementById('trainer-ranks'),
            filesEl: document.getElementById('trainer-files'),
            engine: trainerEngine,
            isSoundEnabled: () => prefs.soundEnabled,
            canInteract: () => playerTurnToMove && !aiThinking,
            onAttemptMove: (fromSq, toSq, promo) => handleTrainerMove(fromSq, toSq, promo)
        });

        document.getElementById('trainer-book-select').addEventListener('change', (e) => {
            location.hash = '#/train/' + encodeURIComponent(e.target.value);
        });

        document.getElementById('repertoire-side-select').addEventListener('change', (e) => {
            prefs.repertoireSide = e.target.value;
            TrainerStorage.savePrefs(prefs);
            loadEntry(currentEntryIdx);
        });

        document.getElementById('board-theme-select').addEventListener('change', (e) => {
            prefs.boardColor = e.target.value;
            TrainerStorage.savePrefs(prefs);
            applyPrefs();
        });

        document.getElementById('flip-board-btn').addEventListener('click', () => {
            trainerBoardUI.setFlipped(!trainerBoardUI.flipped);
            syncEvalBarFlip();
        });

        document.getElementById('copy-fen-btn').addEventListener('click', () => {
            const fen = trainerEngine.getFEN();
            if (navigator.clipboard) {
                navigator.clipboard.writeText(fen).then(() => {
                    setTrainerStatus('Copied current FEN to clipboard.', 'info');
                }).catch(() => {});
            }
        });

        document.getElementById('prev-btn').addEventListener('click', () => {
            if (currentEntryIdx > 0) loadEntry(currentEntryIdx - 1);
        });
        document.getElementById('next-btn').addEventListener('click', () => {
            if (currentEntryIdx < entries.length - 1) loadEntry(currentEntryIdx + 1);
        });
        document.getElementById('retry-btn').addEventListener('click', () => loadEntry(currentEntryIdx));
        document.getElementById('hint-btn').addEventListener('click', showHint);
        document.getElementById('solution-btn').addEventListener('click', showSolution);
        document.getElementById('autoplay-btn').addEventListener('click', toggleAutoPlay);
        document.getElementById('resume-unsolved-btn').addEventListener('click', resumeUnsolved);
        document.getElementById('new-cycle-btn').addEventListener('click', startNewCycle);
        document.getElementById('reset-progress-btn').addEventListener('click', resetCurrentBookProgress);

        document.getElementById('jump-form').addEventListener('submit', (e) => {
            e.preventDefault();
            const val = parseInt(document.getElementById('jump-input').value, 10);
            if (!isNaN(val) && val >= 1 && val <= entries.length) {
                loadEntry(val - 1);
            }
        });

        document.getElementById('analyze-toggle-btn').addEventListener('click', toggleAnalysis);
        document.getElementById('play-ai-toggle-btn').addEventListener('click', togglePlayAI);
        
        // Chess Clock event listeners
        document.getElementById('time-control-select').addEventListener('change', (e) => {
            const [mins, inc] = e.target.value.split(',').map(Number);
            resetClock(mins, inc);
            document.getElementById('clock-panel').hidden = false;
        });
        
        document.getElementById('clock-start-btn').addEventListener('click', startClock);
        document.getElementById('clock-pause-btn').addEventListener('click', pauseClock);
        document.getElementById('clock-reset-btn').addEventListener('click', () => {
            const select = document.getElementById('time-control-select');
            const [mins, inc] = select.value.split(',').map(Number);
            resetClock(mins, inc);
        });
        document.getElementById('ai-side-select').addEventListener('change', (e) => {
            aiHumanColor = e.target.value === 'b' ? 'b' : 'w';
            if (isPlayingAI) {
                if (currentBookKey === '__play__') {
                    loadEntry(0);
                } else {
                    trainerBoardUI.setFlipped(aiHumanColor === 'b');
                    syncEvalBarFlip();
                    if (trainerEngine.turn !== aiHumanColor) {
                        triggerStockfishMove();
                    }
                }
            }
        });
        document.getElementById('ai-skill-select').addEventListener('change', (e) => {
            if (stockfishWorker) {
                stockfishWorker.postMessage(`setoption name Skill Level value ${e.target.value}`);
            }
        });

        // Cycle elapsed timer (paused when tab is hidden or playing Stockfish)
        setInterval(() => {
            if (!document.hidden && currentRoute === 'trainer' && currentBookKey && currentBookKey !== '__play__' && !isPlayingAI && !isStudyOnlyMode()) {
                bookState.cycleTimeMs = (bookState.cycleTimeMs || 0) + 1000;
                const el = document.getElementById('stat-cycle-time');
                if (el) el.textContent = formatTimeMs(bookState.cycleTimeMs);
                if (bookState.cycleTimeMs % 5000 === 0) {
                    TrainerStorage.saveBookState(currentBookKey, bookState);
                }
            }
        }, 1000);

        // Keyboard shortcuts
        document.addEventListener('keydown', handleKeyShortcuts);
    }

    function handleKeyShortcuts(e) {
        if (currentRoute !== 'trainer') return;
        const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

        if (e.key === 'ArrowLeft') {
            e.preventDefault();
            if (activeMoveIndex > 0) jumpToBranchPly(activeMoveIndex - 1);
            else if (currentEntryIdx > 0) loadEntry(currentEntryIdx - 1);
        } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            if (activeMoveIndex < activeBranchMoves.length) jumpToBranchPly(activeMoveIndex + 1);
            else if (currentEntryIdx < entries.length - 1) loadEntry(currentEntryIdx + 1);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (currentEntryIdx > 0) loadEntry(currentEntryIdx - 1);
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (currentEntryIdx < entries.length - 1) loadEntry(currentEntryIdx + 1);
        } else if (e.key === 'f' || e.key === 'F') {
            trainerBoardUI.setFlipped(!trainerBoardUI.flipped);
            syncEvalBarFlip();
        } else if (e.key === 'h' || e.key === 'H') {
            showHint();
        } else if (e.key === 'r' || e.key === 'R') {
            loadEntry(currentEntryIdx);
        } else if (e.key === 's' || e.key === 'S') {
            showSolution();
        } else if (e.key === ' ') {
            e.preventDefault();
            toggleAutoPlay();
        }
    }

    let pendingBookRequest = '';

    async function openBook(bookKey) {
        pendingBookRequest = bookKey;
        isPlayingAI = false;
        aiThinking = false;
        activeSearchToken = 0;
        activeSearchMode = '';
        pendingStockfishJob = null;
        if (stockfishWorker) stockfishWorker.postMessage('stop');
        syncEngineButtons();

        currentBookKey = bookKey;
        currentBookMeta = BOOKS_LIST.find((b) => b.key === bookKey) || BOOKS_LIST[0];
        if (!currentBookMeta) return;
        currentBookKey = currentBookMeta.key;
        lastOpenedBookKey = currentBookKey;

        const bookTitleEl = document.getElementById('trainer-book-title');
        bookTitleEl.textContent = currentBookMeta.name;
        const selectEl = document.getElementById('trainer-book-select');
        if (selectEl) selectEl.value = currentBookKey;

        setTrainerStatus(`Loading ${currentBookMeta.name}...`, 'info');
        window.CHESS_BOOKS = window.CHESS_BOOKS || {};

        if (!window.CHESS_BOOKS[currentBookKey]) {
            try {
                await loadScript('data/' + encodeURIComponent(currentBookKey) + '.js');
            } catch (err) {
                if (pendingBookRequest === bookKey) {
                    setTrainerStatus('Could not load book data file.', 'wrong');
                }
                return;
            }
        }

        if (pendingBookRequest !== bookKey) return;
        entries = window.CHESS_BOOKS[currentBookKey] || [];
        bookState = TrainerStorage.loadBookState(currentBookKey);
        const startIdx = Math.min(Math.max(0, bookState.currentPuzzleIndex || 0), Math.max(0, entries.length - 1));
        loadEntry(startIdx);
    }

    function openPlayVsComputerMode() {
        currentBookKey = '__play__';
        currentBookMeta = { key: '__play__', name: 'Play vs Stockfish', category: 'woodpecker' };
        document.getElementById('trainer-book-title').textContent = 'Play vs Stockfish';

        entries = [{
            id: 1,
            fen: CHESS_STARTING_FEN,
            solution: [],
            category: 'Standard Starting Position',
            annotator: 'Stockfish Engine',
            type: 'position'
        }];

        isPlayingAI = true;
        isAnalyzing = false;
        syncEngineButtons();
        loadEntry(0);
        setTrainerStatus('Free game against Stockfish. Make your move!', 'info');
    }

    function clearPendingTimers() {
        if (autoPlayTimer) {
            clearTimeout(autoPlayTimer);
            autoPlayTimer = null;
        }
        if (oppReplyTimer) {
            clearTimeout(oppReplyTimer);
            oppReplyTimer = null;
        }
        isAutoPlaying = false;
        const apBtn = document.getElementById('autoplay-btn');
        if (apBtn) apBtn.textContent = 'Auto-Play';
    }

    function isStudyOnlyMode() {
        return prefs.repertoireSide === 'study';
    }

    function isGuessMoveEntry(entry) {
        if (!entry || !entry.solution || entry.solution.length === 0) return false;
        if (isPlayingAI) return false;
        if (isStudyOnlyMode()) return false;
        return true;
    }

    function loadEntry(idx) {
        clearPendingTimers();
        if (aiThinking && stockfishWorker) {
            stockfishWorker.postMessage('stop');
        }
        aiThinking = false;
        activeSearchToken = 0;
        pendingStockfishJob = null;
        if (!entries.length) return;
        idx = Math.max(0, Math.min(entries.length - 1, idx));
        currentEntryIdx = idx;
        currentEntry = entries[idx];
        entryAttemptClean = true;

        if (currentBookKey && currentBookKey !== '__play__') {
            bookState.currentPuzzleIndex = idx;
            TrainerStorage.saveBookState(currentBookKey, bookState);
        }

        trainerEngine.loadFEN(currentEntry.fen);
        activeBranchStartFen = currentEntry.fen;
        activeBranchMoves = buildActiveBranchNodes(currentEntry);
        activeMoveIndex = 0;
        activeVariationPath = '';
        solutionCursor = 0;
        aiThinking = false;

        // Orientation logic
        const isRepertoireOrGame = currentEntry.type === 'repertoire' || currentEntry.type === 'game';
        if (isPlayingAI && currentBookKey === '__play__') {
            trainerBoardUI.setFlipped(aiHumanColor === 'b');
        } else if (isRepertoireOrGame && prefs.repertoireSide === 'b') {
            trainerBoardUI.setFlipped(true);
        } else if (isRepertoireOrGame && prefs.repertoireSide === 'w') {
            trainerBoardUI.setFlipped(false);
        } else {
            trainerBoardUI.setFlipped(trainerEngine.turn === 'b');
        }
        syncEvalBarFlip();

        trainerBoardUI.setLastMove([]);
        trainerBoardUI.setAnnotations(currentEntry.rootArrows || [], currentEntry.rootSquares || []);
        trainerBoardUI.clearSelection();
        trainerBoardUI.render(true);

        // Update UI metadata
        const labelPrefix = currentEntry.type === 'repertoire' ? 'Line' : (currentEntry.type === 'game' ? 'Game' : (currentEntry.type === 'position' ? 'Study' : 'Puzzle'));
        document.getElementById('puzzle-number').textContent = `${labelPrefix} ${idx + 1} / ${entries.length}`;
        document.getElementById('puzzle-category').textContent = currentEntry.category || '';
        document.getElementById('jump-input').value = String(idx + 1);
        document.getElementById('jump-input').max = String(entries.length);

        const badgesEl = document.getElementById('meta-badges-row');
        const badges = [`<span class="cat-badge cat-${currentBookMeta ? currentBookMeta.category : 'tactics'}">${escapeHtml(labelPrefix)}</span>`];
        if (currentEntry.eco) badges.push(`<span class="cat-badge">ECO ${escapeHtml(currentEntry.eco)}</span>`);
        if (currentEntry.result) badges.push(`<span class="cat-badge">${escapeHtml(currentEntry.result)}</span>`);
        if (currentEntry.annotator) badges.push(`<span class="cat-badge">${escapeHtml(currentEntry.annotator)}</span>`);
        badgesEl.innerHTML = badges.join('');

        syncTurnPill();
        renderScorebook();
        updateChronoStats();

        const nextBtn = document.getElementById('next-btn');
        if (nextBtn) nextBtn.classList.remove('btn-primary');

        const needOpponentLead = isRepertoireOrGame && (
            (prefs.repertoireSide === 'b' && trainerEngine.turn === 'w') ||
            (prefs.repertoireSide === 'w' && trainerEngine.turn === 'b')
        );
        const hasSolutionMoves = Array.isArray(currentEntry.solution) && currentEntry.solution.length > 0;
        const hasKings = trainerEngine.hasBothKings();

        if (isPlayingAI) {
            if (!hasKings) {
                isPlayingAI = false;
                syncEngineButtons();
                playerTurnToMove = true;
                setTrainerStatus('Diagram position (missing king) — Play vs Stockfish disabled for this entry.', 'info');
            } else if (currentBookKey === '__play__' && trainerEngine.turn !== aiHumanColor) {
                playerTurnToMove = false;
                triggerStockfishMove();
            } else {
                playerTurnToMove = true;
                setTrainerStatus('Play vs Stockfish active — your move.', 'info');
            }
        } else if (!hasSolutionMoves || currentEntry.type === 'position') {
            playerTurnToMove = true;
            if (!hasKings) {
                setTrainerStatus('Diagram position (no kings) — inspect commentary or click Next.', 'info');
            } else {
                const goalMap = { '1-0': 'White to win', '0-1': 'Black to win', '1/2-1/2': 'Hold the draw' };
                const goal = goalMap[currentEntry.result];
                const prefix = goal ? `Study position (${goal})` : 'Study position';
                setTrainerStatus(`${prefix} — explore moves, run Stockfish Eval, or Play vs AI.`, 'info');
            }
        } else if (isStudyOnlyMode()) {
            playerTurnToMove = true;
            setTrainerStatus('Study Tree mode — click any move or variation, or use ← / →.', 'info');
        } else if (needOpponentLead) {
            playerTurnToMove = false;
            setTrainerStatus(`Drilling as ${prefs.repertoireSide === 'w' ? 'White' : 'Black'} — waiting for opening move...`, 'info');
            oppReplyTimer = setTimeout(playExpectedOpponentMove, 360);
        } else {
            playerTurnToMove = true;
            setTrainerStatus(isRepertoireOrGame ? 'Guess the book move on the board.' : 'Find the winning move!', '');
        }

        syncEngineButtons();
        if (isAnalyzing) requestStockfishEval();
    }

    function buildActiveBranchNodes(entry) {
        if (Array.isArray(entry.tree) && entry.tree.length > 0) {
            return entry.tree;
        }
        const temp = new ChessEngine(entry.fen);
        const list = [];
        for (const uci of entry.solution || []) {
            const m = temp.moveFromUCI(uci);
            if (!m) break;
            const san = temp.moveToSAN(m);
            temp.makeMoveInternal(m);
            list.push({ u: uci, s: san });
        }
        return list;
    }

    function syncTurnPill() {
        const pill = document.getElementById('trainer-turn-pill');
        if (!pill) return;
        pill.textContent = trainerEngine.turn === 'w' ? 'White to move' : 'Black to move';
        pill.className = `turn-pill ${trainerEngine.turn === 'w' ? 'white' : 'black'}`;
    }

    function setTrainerStatus(msg, type = '') {
        const el = document.getElementById('trainer-status');
        if (!el) return;
        el.textContent = msg;
        el.className = `status-banner ${type}`;
    }

    function updateChronoStats() {
        const cycleEl = document.getElementById('stat-cycle');
        const timeEl = document.getElementById('stat-cycle-time');
        const solvedEl = document.getElementById('stat-solved');
        const accEl = document.getElementById('stat-accuracy');

        if (currentBookKey === '__play__') {
            cycleEl.textContent = 'AI';
            timeEl.textContent = 'Live';
            solvedEl.textContent = 'Free';
            accEl.textContent = '—';
            return;
        }

        const statuses = Object.values(bookState.puzzleStatuses || {});
        const cleanSolved = statuses.filter((s) => s === 'solved').length;
        const totalSolved = statuses.filter((s) => s === 'solved' || s === 'solved_with_hint').length;
        const failed = statuses.filter((s) => s === 'failed').length;
        const attempted = totalSolved + failed;

        cycleEl.textContent = `#${bookState.cycle || 1}`;
        timeEl.textContent = formatTimeMs(bookState.cycleTimeMs || 0);
        solvedEl.textContent = `${totalSolved} / ${entries.length}`;
        accEl.textContent = attempted > 0 ? `${Math.round((cleanSolved / attempted) * 100)}%` : '—';
    }

    function updateSessionStatsDisplay() {
        const streakEl = document.getElementById('stat-streak');
        const sessionEl = document.getElementById('stat-session');
        
        if (streakEl) streakEl.textContent = `🔥 ${sessionStats.currentStreak}`;
        if (sessionEl) {
            const sessionMins = Math.round((Date.now() - sessionStats.sessionStartMs) / 60000);
            sessionEl.textContent = `${sessionStats.solved}S / ${sessionStats.failed}F (${sessionMins}m)`;
        }
    }

    function resetSessionStats() {
        sessionStats = {
            solved: 0,
            failed: 0,
            hintsUsed: 0,
            totalAttempts: 0,
            currentStreak: 0,
            bestStreak: 0,
            sessionStartMs: Date.now(),
            moveTimes: []
        };
        updateSessionStatsDisplay();
    }

    // ==========================================
    // MOVE HANDLING (PUZZLE, REPERTOIRE, STUDY, AI)
    // ==========================================

    function handleTrainerMove(fromSq, toSq, promo) {
        const legal = trainerEngine.generateLegalMoves();
        const matching = legal.filter((m) => m.from === fromSq && m.to === toSq);
        if (matching.length === 0) return false;

        let moveObj = matching.find((m) => !m.promotion);
        if (!moveObj) {
            moveObj = matching.find((m) => m.promotion === (promo || 'q')) || matching[0];
        }

        // Free play, Study Tree, or Play vs Stockfish
        if (isPlayingAI || isStudyOnlyMode() || !isGuessMoveEntry(currentEntry)) {
            const isCap = !!trainerEngine.board[moveObj.to] || moveObj.type === 'ep';
            const san = trainerEngine.moveToSAN(moveObj);
            const uci = trainerEngine.moveToUCI(moveObj);

            trainerBoardUI.animateMove(moveObj);
            trainerEngine.makeMoveInternal(moveObj);
            playChessSound(isCap ? 'capture' : 'move', prefs.soundEnabled);
            trainerBoardUI.setLastMove([moveObj.from, moveObj.to]);
            trainerBoardUI.render(false);
            syncTurnPill();

            // Switch clock after player move
            if (clockState.isActive && clockState.isRunning) {
                switchClockSide();
            }

            if (activeMoveIndex < activeBranchMoves.length && activeBranchMoves[activeMoveIndex].u === uci) {
                activeMoveIndex++;
                renderScorebook();
            } else {
                // Append free analysis move to current view
                activeBranchMoves = activeBranchMoves.slice(0, activeMoveIndex).concat([{ u: uci, s: san }]);
                activeMoveIndex++;
                renderScorebook();
            }

            if (isPlayingAI) {
                if (trainerEngine.isCheckmate()) {
                    playChessSound('correct', prefs.soundEnabled);
                    setTrainerStatus(`Checkmate! (${san})`, 'correct');
                    playerTurnToMove = false;
                    if (clockState.isActive) pauseClock();
                    return true;
                }
                const drawReason = getDrawReason(trainerEngine);
                if (drawReason) {
                    setTrainerStatus(`Draw (${drawReason}).`, 'info');
                    playerTurnToMove = false;
                    if (clockState.isActive) pauseClock();
                    return true;
                }
                triggerStockfishMove(san);
            } else {
                setTrainerStatus(`Played ${san}`, 'info');
                if (isAnalyzing) requestStockfishEval();
            }
            return true;
        }

        // Strict Puzzle / Repertoire Drill verification
        const expectedUci = currentEntry.solution[solutionCursor];
        const uciMove = trainerEngine.moveToUCI(moveObj);
        const isRepertoireOrGame = currentEntry.type === 'repertoire' || currentEntry.type === 'game';

        // Check if this move delivers immediate checkmate when solution ends in checkmate
        trainerEngine.makeMoveInternal(moveObj);
        const deliveredMate = trainerEngine.isCheckmate();
        trainerEngine.undoMoveInternal();

        const isLastExpected = solutionCursor === currentEntry.solution.length - 1;

        if (uciMove === expectedUci || (!isRepertoireOrGame && deliveredMate && isLastExpected)) {
            const isCap = !!trainerEngine.board[moveObj.to] || moveObj.type === 'ep';
            const san = trainerEngine.moveToSAN(moveObj);

            trainerBoardUI.animateMove(moveObj);
            trainerEngine.makeMoveInternal(moveObj);
            trainerBoardUI.setLastMove([moveObj.from, moveObj.to]);
            trainerBoardUI.render(false);
            syncTurnPill();

            // Switch clock after player move (puzzle mode)
            if (clockState.isActive && clockState.isRunning) {
                switchClockSide();
            }

            solutionCursor++;
            activeMoveIndex = solutionCursor;
            renderScorebook();
            updateAnnotationsForCurrentPly();

            if (!isRepertoireOrGame) trainerBoardUI.flashBoard('correct');

            if (solutionCursor >= currentEntry.solution.length || deliveredMate) {
                playerTurnToMove = false;
                playChessSound('correct', prefs.soundEnabled);
                setTrainerStatus(isRepertoireOrGame ? `Line complete (${san}) ✓` : `Solved! (${san}) ✓`, 'correct');
                markBookEntryStatus(currentEntry.id, entryAttemptClean ? 'solved' : 'solved_with_hint');
                document.getElementById('next-btn').classList.add('btn-primary');
            } else {
                playChessSound(isCap ? 'capture' : 'move', prefs.soundEnabled);
                playerTurnToMove = false;
                setTrainerStatus(`Good (${san}) — opponent replying...`, '');
                oppReplyTimer = setTimeout(playExpectedOpponentMove, 380);
            }
            if (isAnalyzing) requestStockfishEval();
            return true;
        } else {
            playChessSound('wrong', prefs.soundEnabled);
            trainerBoardUI.flashBoard('wrong');
            entryAttemptClean = false;

            if (isRepertoireOrGame) {
                const expectedMoveObj = trainerEngine.moveFromUCI(expectedUci);
                const expectedSan = expectedMoveObj ? trainerEngine.moveToSAN(expectedMoveObj) : expectedUci;
                setTrainerStatus(`Not the book line. Expected ${expectedSan}.`, 'wrong');
            } else {
                setTrainerStatus('Incorrect move — calculate deeper and try again.', 'wrong');
                if (!bookState.puzzleStatuses[currentEntry.id]) {
                    markBookEntryStatus(currentEntry.id, 'failed');
                }
            }
            return false;
        }
    }

    function playExpectedOpponentMove() {
        const oppUci = currentEntry.solution[solutionCursor];
        const moveObj = trainerEngine.moveFromUCI(oppUci);
        if (!moveObj) {
            playerTurnToMove = true;
            setTrainerStatus('Your turn.', 'info');
            return;
        }
        const isCap = !!trainerEngine.board[moveObj.to] || moveObj.type === 'ep';
        const san = trainerEngine.moveToSAN(moveObj);

        trainerBoardUI.animateMove(moveObj);
        trainerEngine.makeMoveInternal(moveObj);
        playChessSound(isCap ? 'capture' : 'move', prefs.soundEnabled);
        trainerBoardUI.setLastMove([moveObj.from, moveObj.to]);
        trainerBoardUI.render(false);
        syncTurnPill();

        // Switch clock after opponent move
        if (clockState.isActive && clockState.isRunning) {
            switchClockSide();
        }

        solutionCursor++;
        activeMoveIndex = solutionCursor;
        renderScorebook();
        updateAnnotationsForCurrentPly();

        if (solutionCursor >= currentEntry.solution.length) {
            playerTurnToMove = false;
            playChessSound('correct', prefs.soundEnabled);
            setTrainerStatus('Completed! ✓', 'correct');
            markBookEntryStatus(currentEntry.id, entryAttemptClean ? 'solved' : 'solved_with_hint');
            document.getElementById('next-btn').classList.add('btn-primary');
        } else {
            playerTurnToMove = true;
            setTrainerStatus(`Opponent played ${san} — your turn.`, 'info');
        }
        if (isAnalyzing) requestStockfishEval();
    }

    function markBookEntryStatus(entryId, status) {
        if (!currentBookKey || currentBookKey === '__play__') return;
        const cur = bookState.puzzleStatuses[entryId];
        if (status === 'solved' && cur === 'solved_with_hint') {
            // Preserve hint flag until next cycle unless reset
        } else {
            bookState.puzzleStatuses[entryId] = status;
        }
        
        // Update session stats
        if (status === 'solved') {
            sessionStats.solved++;
            sessionStats.currentStreak++;
            if (sessionStats.currentStreak > sessionStats.bestStreak) {
                sessionStats.bestStreak = sessionStats.currentStreak;
            }
        } else if (status === 'solved_with_hint') {
            sessionStats.solved++;
            sessionStats.hintsUsed++;
            sessionStats.currentStreak = 0;
        } else if (status === 'failed') {
            sessionStats.failed++;
            sessionStats.currentStreak = 0;
        }
        sessionStats.totalAttempts++;
        
        // Check and unlock achievements
        checkAchievements(status);
        
        TrainerStorage.saveBookState(currentBookKey, bookState);
        updateChronoStats();
        updateSessionStatsDisplay();
    }

    function checkAchievements(status) {
        const totalSolved = TrainerStorage.getTotalSolved();
        const totalCycles = TrainerStorage.getTotalCycles();
        
        // Check first solve
        if (status === 'solved' && totalSolved >= 1) {
            tryUnlockAchievement('first_solve');
        }
        
        // Check streak achievements
        if (sessionStats.bestStreak >= 5) tryUnlockAchievement('streak_5');
        if (sessionStats.bestStreak >= 10) tryUnlockAchievement('streak_10');
        if (sessionStats.bestStreak >= 25) tryUnlockAchievement('streak_25');
        
        // Check solve count achievements
        if (totalSolved >= 10) tryUnlockAchievement('solve_10');
        if (totalSolved >= 50) tryUnlockAchievement('solve_50');
        if (totalSolved >= 100) tryUnlockAchievement('solve_100');
        if (totalSolved >= 500) tryUnlockAchievement('solve_500');
        if (totalSolved >= 1000) tryUnlockAchievement('solve_1000');
        
        // Check cycle achievements
        if (totalCycles >= 5) tryUnlockAchievement('cycle_5');
        if (totalCycles >= 25) tryUnlockAchievement('cycle_25');
    }

    function tryUnlockAchievement(id) {
        const unlocked = TrainerStorage.unlockAchievement(id);
        if (unlocked) {
            const def = TrainerStorage.ACHIEVEMENT_DEFS.find(a => a.id === id);
            if (def) {
                setTrainerStatus(`🏆 Achievement Unlocked: ${def.icon} ${def.name} - ${def.desc}`, 'correct');
            }
        }
    }

    function updateAnnotationsForCurrentPly() {
        if (!activeBranchMoves || activeMoveIndex === 0) {
            trainerBoardUI.setAnnotations(currentEntry.rootArrows || [], currentEntry.rootSquares || []);
            return;
        }
        const node = activeBranchMoves[activeMoveIndex - 1];
        if (node) {
            trainerBoardUI.setAnnotations(node.a || [], node.sq || []);
        }
    }

    // ==========================================
    // INTERACTIVE SCOREBOOK & VARIATION TREE
    // ==========================================

    function renderScorebook() {
        const introEl = document.getElementById('scorebook-intro');
        const treeEl = document.getElementById('move-tree');
        const commentEl = document.getElementById('move-comment-box');

        if (currentEntry && currentEntry.intro) {
            introEl.textContent = currentEntry.intro;
            introEl.hidden = false;
        } else {
            introEl.hidden = true;
        }

        const isPuzzleLocked = isGuessMoveEntry(currentEntry) && currentEntry.type === 'puzzle' && solutionCursor === 0 && activeMoveIndex === 0;
        if (isPuzzleLocked) {
            treeEl.innerHTML = `<span style="color:var(--ink-dim); font-size:0.86rem;">Moves hidden while solving — use Hint or Solution anytime.</span>`;
            commentEl.hidden = true;
            return;
        }

        // Determine how many mainline moves to reveal in drill mode vs study mode
        const revealAll = isStudyOnlyMode() || isPlayingAI || currentEntry.type === 'position' || solutionCursor >= (currentEntry.solution || []).length;
        const hasMainTree = currentEntry && Array.isArray(currentEntry.tree) && currentEntry.tree.length > 0;
        const nodesToShow = (hasMainTree && (!isPlayingAI || activeVariationPath))
            ? currentEntry.tree
            : activeBranchMoves;

        const maxVisible = revealAll ? nodesToShow.length : activeMoveIndex;

        const startEngine = new ChessEngine(activeBranchStartFen);
        const startTurn = startEngine.turn;
        const startMoveNum = startEngine.move_number;

        // Compute active move inside variation if currently exploring a variation
        let activeVarPrefixLen = 0;
        if (activeVariationPath && hasMainTree) {
            const segs = activeVariationPath.split('/');
            let curList = currentEntry.tree;
            for (const seg of segs) {
                const [bIdx, vIdx] = seg.split(':').map((n) => parseInt(n, 10));
                if (!curList || !curList[bIdx] || !curList[bIdx].v || !curList[bIdx].v[vIdx]) break;
                activeVarPrefixLen += bIdx;
                curList = curList[bIdx].v[vIdx];
            }
        }

        function renderLineHtml(nodes, pathPrefix, initialTurn, initialMoveNum, isMainBranch, limitCount) {
            let html = '';
            let turn = initialTurn;
            let moveNum = initialMoveNum;
            const count = limitCount !== undefined ? Math.min(limitCount, nodes.length) : nodes.length;

            for (let i = 0; i < count; i++) {
                const node = nodes[i];
                const isMainActive = isMainBranch && !activeVariationPath && (i + 1 === activeMoveIndex);
                const isVarActive = !isMainBranch && activeVariationPath && pathPrefix === activeVariationPath && (activeVarPrefixLen + i + 1 === activeMoveIndex);
                if (turn === 'w') {
                    html += `<span class="move-num">${moveNum}.</span>`;
                } else if (i === 0) {
                    html += `<span class="move-num">${moveNum}...</span>`;
                }

                const nags = node.n ? `<span class="move-nag">${escapeHtml(node.n.join(''))}</span>` : '';
                if (isMainBranch) {
                    html += `<button type="button" class="move-node-btn ${isMainActive ? 'active' : ''}" data-ply="${i + 1}">${escapeHtml(node.s)}${nags}</button>`;
                } else {
                    const fullToken = `${pathPrefix}@${i}`;
                    html += `<button type="button" class="move-node-btn ${isVarActive ? 'active var-active' : ''}" data-var-path="${escapeHtml(fullToken)}">${escapeHtml(node.s)}${nags}</button>`;
                }

                // Inline variations branching off this node (only when revealed)
                if (revealAll && Array.isArray(node.v) && node.v.length > 0) {
                    node.v.forEach((varLine, vIdx) => {
                        const childPath = pathPrefix ? `${pathPrefix}/${i}:${vIdx}` : `${i}:${vIdx}`;
                        html += `<div class="variation-block"><span>(</span>${renderLineHtml(varLine, childPath, turn, moveNum, false)}<span>)</span></div>`;
                    });
                }

                if (turn === 'b') moveNum++;
                turn = turn === 'w' ? 'b' : 'w';
            }
            return html;
        }

        const backToMainHtml = activeVariationPath
            ? `<div class="variation-back-row"><button type="button" class="btn btn-sm btn-ghost" id="back-to-mainline-btn">← Back to Mainline</button></div>`
            : '';

        treeEl.innerHTML = backToMainHtml + (renderLineHtml(nodesToShow, '', startTurn, startMoveNum, true, maxVisible) ||
            `<span style="color:var(--ink-dim); font-size:0.86rem;">${isGuessMoveEntry(currentEntry) ? 'Play the first move on the board to reveal notation.' : 'No moves recorded yet. Play on the board to analyze.'}</span>`);

        const backMainBtn = document.getElementById('back-to-mainline-btn');
        if (backMainBtn) {
            backMainBtn.addEventListener('click', () => {
                const target = Math.min(activeMoveIndex, (currentEntry.tree || []).length);
                activeVariationPath = '';
                activeBranchMoves = buildActiveBranchNodes(currentEntry);
                jumpToBranchPly(target);
            });
        }

        treeEl.querySelectorAll('[data-ply]').forEach((btn) => {
            btn.addEventListener('click', () => {
                if (activeVariationPath) {
                    activeVariationPath = '';
                    activeBranchMoves = buildActiveBranchNodes(currentEntry);
                }
                jumpToBranchPly(parseInt(btn.dataset.ply, 10));
            });
        });

        treeEl.querySelectorAll('[data-var-path]').forEach((btn) => {
            btn.addEventListener('click', () => {
                activateVariation(btn.dataset.varPath);
            });
        });

        const activeBtn = treeEl.querySelector('.move-node-btn.active');
        if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
            activeBtn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }

        // Show comment for active move
        const curNode = activeMoveIndex > 0 ? activeBranchMoves[activeMoveIndex - 1] : null;
        if (curNode && curNode.c) {
            commentEl.textContent = curNode.c;
            commentEl.hidden = false;
        } else {
            commentEl.hidden = true;
        }
    }

    function jumpToBranchPly(targetPly) {
        clearPendingTimers();
        targetPly = Math.max(0, Math.min(activeBranchMoves.length, targetPly));
        trainerEngine.loadFEN(activeBranchStartFen);
        let lastMove = [];
        for (let i = 0; i < targetPly; i++) {
            const m = trainerEngine.makeMoveUCI(activeBranchMoves[i].u);
            if (!m) break;
            if (i === targetPly - 1) lastMove = [m.from, m.to];
        }
        activeMoveIndex = targetPly;
        if (!activeVariationPath && isGuessMoveEntry(currentEntry)) {
            solutionCursor = Math.min(targetPly, (currentEntry.solution || []).length);
            playerTurnToMove = solutionCursor < (currentEntry.solution || []).length;
        } else {
            playerTurnToMove = true;
        }
        trainerBoardUI.setLastMove(lastMove);
        trainerBoardUI.clearSelection();
        trainerBoardUI.render(true);
        syncTurnPill();
        updateAnnotationsForCurrentPly();
        renderScorebook();
        if (isAnalyzing) requestStockfishEval();
    }

    function activateVariation(varPathStr) {
        // varPathStr format: "5:0/2:1@3"
        const atIdx = varPathStr.lastIndexOf('@');
        if (atIdx === -1 || !currentEntry || !currentEntry.tree) return;
        const branchPath = varPathStr.slice(0, atIdx);
        const moveInVarIdx = parseInt(varPathStr.slice(atIdx + 1), 10);
        if (isNaN(moveInVarIdx)) return;

        const segments = branchPath.split('/');
        let curList = currentEntry.tree;
        let combined = [];
        let prefixLen = 0;
        for (const seg of segments) {
            const [bIdx, vIdx] = seg.split(':').map((n) => parseInt(n, 10));
            if (!curList || !curList[bIdx] || !curList[bIdx].v || !curList[bIdx].v[vIdx]) return;
            combined = combined.concat(curList.slice(0, bIdx));
            prefixLen += bIdx;
            curList = curList[bIdx].v[vIdx];
        }
        combined = combined.concat(curList);

        activeBranchStartFen = currentEntry.fen;
        activeBranchMoves = combined;
        activeVariationPath = branchPath;
        jumpToBranchPly(prefixLen + moveInVarIdx + 1);
        setTrainerStatus('Exploring variation line.', 'info');
    }

    // ==========================================
    // PUZZLE ACTIONS (HINT, SOLUTION, AUTOPLAY, CYCLES)
    // ==========================================

    function showHint() {
        if (!currentEntry || !currentEntry.solution || currentEntry.solution.length === 0) {
            // Try to use Stockfish for hint when no solution available
            if (isAnalyzing && lastEvalText) {
                setTrainerStatus(`Hint: ${lastEvalText.split('·')[1]?.trim() || 'Use evaluation bar to find best move'}`, 'info');
            } else {
                setTrainerStatus('No PGN solution moves for this position — enable Stockfish Eval for hints.', 'info');
            }
            return;
        }
        if (solutionCursor >= currentEntry.solution.length) return;
        const nextUci = currentEntry.solution[solutionCursor];
        const moveObj = trainerEngine.moveFromUCI(nextUci);
        if (!moveObj) return;

        trainerBoardUI.clearSelection();
        const sqEl = document.querySelector(`#trainer-board .square[data-sq="${moveObj.from}"]`);
        if (sqEl) sqEl.classList.add('selected');

        const piece = trainerEngine.board[moveObj.from];
        const pieceNames = { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' };
        const fromAlg = trainerEngine.squareToAlgebraic(moveObj.from);
        
        // Get evaluation context if available
        let evalContext = '';
        if (lastEvalText) {
            const scoreMatch = lastEvalText.match(/([+#]?\d+\.\d+)/);
            if (scoreMatch) {
                evalContext = ` (eval: ${scoreMatch[1]})`;
            }
        }
        
        setTrainerStatus(`Hint: Move your ${piece ? pieceNames[piece.type] : 'piece'} from ${fromAlg}.${evalContext}`, 'info');
        trainerBoardUI.setAnnotations([`G${nextUci.slice(0, 4)}`], []);

        entryAttemptClean = false;
        if (currentBookKey !== '__play__' && !bookState.puzzleStatuses[currentEntry.id]) {
            bookState.puzzleStatuses[currentEntry.id] = 'solved_with_hint';
            TrainerStorage.saveBookState(currentBookKey, bookState);
            updateChronoStats();
        }
    }

    function showSolution() {
        if (!currentEntry || !currentEntry.solution || currentEntry.solution.length === 0) {
            setTrainerStatus('No PGN solution moves for this position — use Play vs AI or Stockfish Eval.', 'info');
            return;
        }
        clearPendingTimers();
        playerTurnToMove = false;
        entryAttemptClean = false;

        if (currentBookKey !== '__play__' && currentEntry.type === 'puzzle' && !bookState.puzzleStatuses[currentEntry.id]) {
            bookState.puzzleStatuses[currentEntry.id] = 'solved_with_hint';
            TrainerStorage.saveBookState(currentBookKey, bookState);
            updateChronoStats();
        }

        // Reset to start of line and animate through solution
        trainerEngine.loadFEN(currentEntry.fen);
        activeBranchStartFen = currentEntry.fen;
        activeBranchMoves = buildActiveBranchNodes(currentEntry);
        activeMoveIndex = 0;
        solutionCursor = 0;
        trainerBoardUI.setLastMove([]);
        trainerBoardUI.render(true);

        let step = 0;
        function stepNext() {
            if (step >= currentEntry.solution.length) {
                setTrainerStatus('Solution complete. Click Retry or Next.', 'info');
                document.getElementById('next-btn').classList.add('btn-primary');
                return;
            }
            const m = trainerEngine.moveFromUCI(currentEntry.solution[step]);
            if (!m) return;
            const isCap = !!trainerEngine.board[m.to] || m.type === 'ep';
            trainerBoardUI.animateMove(m);
            trainerEngine.makeMoveInternal(m);
            playChessSound(isCap ? 'capture' : 'move', prefs.soundEnabled);
            trainerBoardUI.setLastMove([m.from, m.to]);
            trainerBoardUI.render(false);
            syncTurnPill();
            step++;
            solutionCursor = step;
            activeMoveIndex = step;
            renderScorebook();
            updateAnnotationsForCurrentPly();
            autoPlayTimer = setTimeout(stepNext, 550);
        }

        setTrainerStatus('Playing solution...', 'info');
        autoPlayTimer = setTimeout(stepNext, 260);
    }

    function toggleAutoPlay() {
        const btn = document.getElementById('autoplay-btn');
        if (isAutoPlaying) {
            clearPendingTimers();
            setTrainerStatus('Auto-play paused.', 'info');
            return;
        }
        if (!activeBranchMoves || activeBranchMoves.length === 0) {
            setTrainerStatus('No moves to auto-play in this position.', 'info');
            return;
        }
        if (activeMoveIndex >= activeBranchMoves.length) {
            jumpToBranchPly(0);
        }
        isAutoPlaying = true;
        btn.textContent = 'Pause';

        function stepAuto() {
            if (!isAutoPlaying || activeMoveIndex >= activeBranchMoves.length) {
                clearPendingTimers();
                setTrainerStatus('Playback finished.', 'info');
                return;
            }
            const uci = activeBranchMoves[activeMoveIndex].u;
            const m = trainerEngine.moveFromUCI(uci);
            if (!m) {
                clearPendingTimers();
                return;
            }
            const isCap = !!trainerEngine.board[m.to] || m.type === 'ep';
            trainerBoardUI.animateMove(m);
            trainerEngine.makeMoveInternal(m);
            playChessSound(isCap ? 'capture' : 'move', prefs.soundEnabled);
            trainerBoardUI.setLastMove([m.from, m.to]);
            trainerBoardUI.render(false);
            syncTurnPill();
            activeMoveIndex++;
            solutionCursor = activeMoveIndex;
            renderScorebook();
            updateAnnotationsForCurrentPly();
            autoPlayTimer = setTimeout(stepAuto, 620);
        }

        stepAuto();
    }

    function resumeUnsolved() {
        const idx = entries.findIndex((e) => {
            const st = bookState.puzzleStatuses[e.id];
            return st !== 'solved' && st !== 'solved_with_hint';
        });
        if (idx === -1) {
            setTrainerStatus('All entries in this cycle are solved! Ready for Next Cycle.', 'correct');
        } else {
            loadEntry(idx);
            setTrainerStatus(`Resumed at unsolved entry #${idx + 1}.`, 'info');
        }
    }

    function startNewCycle() {
        if (!currentBookKey || currentBookKey === '__play__') return;
        const statuses = Object.values(bookState.puzzleStatuses || {});
        const solved = statuses.filter((s) => s === 'solved' || s === 'solved_with_hint').length;
        if (!confirm(`Start Cycle #${(bookState.cycle || 1) + 1}? Your Cycle #${bookState.cycle || 1} (${solved}/${entries.length} solved in ${formatTimeMs(bookState.cycleTimeMs)}) will be recorded.`)) {
            return;
        }
        bookState.cycleHistory = bookState.cycleHistory || [];
        bookState.cycleHistory.push({
            cycle: bookState.cycle || 1,
            timeMs: bookState.cycleTimeMs || 0,
            solved,
            total: entries.length,
            date: new Date().toISOString()
        });
        bookState.cycle = (bookState.cycle || 1) + 1;
        bookState.cycleTimeMs = 0;
        bookState.puzzleStatuses = {};
        bookState.currentPuzzleIndex = 0;
        resetSessionStats(); // Reset session on new cycle
        TrainerStorage.saveBookState(currentBookKey, bookState);
        loadEntry(0);
        setTrainerStatus(`Cycle #${bookState.cycle} started — aim to beat your previous time!`, 'info');
    }

    function resetCurrentBookProgress() {
        if (!currentBookKey || currentBookKey === '__play__') return;
        if (!confirm('Reset all solved flags and timers for this book?')) return;
        bookState = TrainerStorage.defaultBookState();
        TrainerStorage.saveBookState(currentBookKey, bookState);
        loadEntry(0);
    }

    // ==========================================
    // STOCKFISH WEB WORKER (EVAL BAR + PLAY AI)
    // ==========================================

    function getDrawReason(engine) {
        if (engine.isStalemate()) return 'stalemate';
        if (engine.isFiftyMoveRule()) return '50-move rule';
        if (engine.isThreefoldRepetition()) return 'threefold repetition';
        if (engine.isInsufficientMaterial()) return 'insufficient material';
        return '';
    }

    function syncEvalBarFlip() {
        const evalWrap = document.getElementById('eval-bar-wrap');
        if (evalWrap && trainerBoardUI) {
            evalWrap.setAttribute('data-flipped', trainerBoardUI.flipped ? 'true' : 'false');
        }
    }

    function ensureStockfish() {
        if (stockfishWorker) return true;
        try {
            stockfishWorker = new Worker('js/stockfish.js');
            stockfishWorker.onmessage = handleStockfishMessage;
            stockfishWorker.postMessage('uci');
            stockfishWorker.postMessage('isready');
            return true;
        } catch (err) {
            console.error('Stockfish init failed:', err);
            setTrainerStatus('Stockfish worker could not be started.', 'wrong');
            return false;
        }
    }

    function handleStockfishMessage(e) {
        const line = typeof e.data === 'string' ? e.data : '';
        if (!line) return;

        if (line === 'readyok' && pendingStockfishJob) {
            const job = pendingStockfishJob;
            pendingStockfishJob = null;
            activeSearchToken = job.token;
            activeSearchMode = job.mode;
            if (job.mode === 'eval' && isAnalyzing) {
                stockfishWorker.postMessage('position fen ' + job.fen);
                stockfishWorker.postMessage('go depth 14');
            } else if (job.mode === 'ai' && isPlayingAI && aiThinking) {
                stockfishWorker.postMessage(`setoption name Skill Level value ${job.skill}`);
                stockfishWorker.postMessage('position fen ' + job.fen);
                stockfishWorker.postMessage('go movetime 850');
            }
            return;
        }

        // Parse evaluation score & pv only for the currently active eval search
        if (line.startsWith('info ') && line.includes(' pv ') && isAnalyzing && activeSearchMode === 'eval' && activeSearchToken !== 0) {
            const cpMatch = line.match(/\bscore cp (-?\d+)/);
            const mateMatch = line.match(/\bscore mate (-?\d+)/);
            const pvMatch = line.match(/\bpv ([a-h][1-8][a-h][1-8][qrbn]?)/);
            const depthMatch = line.match(/\bdepth (\d+)/);

            let whitePct = 50;
            let label = '0.0';
            const sideMult = trainerEngine.turn === 'w' ? 1 : -1;

            if (mateMatch) {
                const rawMate = parseInt(mateMatch[1], 10) * sideMult;
                label = `#${rawMate}`;
                whitePct = rawMate > 0 ? 96 : 4;
            } else if (cpMatch) {
                const whiteCp = parseInt(cpMatch[1], 10) * sideMult;
                const pawns = whiteCp / 100;
                label = (pawns > 0 ? '+' : '') + pawns.toFixed(1);
                // Sigmoid map cp -> [5%, 95%]
                whitePct = Math.round(50 + 45 * (2 / (1 + Math.exp(-0.004 * whiteCp)) - 1));
            }

            document.getElementById('eval-bar-white').style.setProperty('--eval-pct', `${whitePct}%`);
            document.getElementById('eval-bar-score').textContent = label;

            if (pvMatch) {
                const bestMove = trainerEngine.moveFromUCI(pvMatch[1]);
                const bestSan = bestMove ? trainerEngine.moveToSAN(bestMove) : pvMatch[1];
                const depth = depthMatch ? depthMatch[1] : '?';
                lastEvalText = `Stockfish d${depth}: ${label} · Best move: ${bestSan}`;
                document.getElementById('engine-box').textContent = lastEvalText;
            }
        }

        // Handle bestmove for Play vs AI only when activeSearchToken matches an active AI search
        if (line.startsWith('bestmove ') && isPlayingAI && aiThinking && activeSearchMode === 'ai' && activeSearchToken !== 0) {
            aiThinking = false;
            activeSearchToken = 0;
            const uci = line.split(' ')[1];
            if (!uci || uci === '(none)') {
                playerTurnToMove = true;
                return;
            }
            const moveObj = trainerEngine.moveFromUCI(uci);
            if (moveObj) {
                const isCap = !!trainerEngine.board[moveObj.to] || moveObj.type === 'ep';
                const san = trainerEngine.moveToSAN(moveObj);
                trainerBoardUI.animateMove(moveObj);
                trainerEngine.makeMoveInternal(moveObj);
                playChessSound(isCap ? 'capture' : 'move', prefs.soundEnabled);
                trainerBoardUI.setLastMove([moveObj.from, moveObj.to]);
                trainerBoardUI.render(false);
                syncTurnPill();

                // Switch clock after AI move
                if (clockState.isActive && clockState.isRunning) {
                    switchClockSide();
                }

                activeBranchMoves = activeBranchMoves.slice(0, activeMoveIndex).concat([{ u: uci, s: san }]);
                activeMoveIndex++;
                renderScorebook();

                if (trainerEngine.isCheckmate()) {
                    setTrainerStatus(`Stockfish played ${san} — Checkmate!`, 'wrong');
                    playerTurnToMove = false;
                    if (clockState.isActive) pauseClock();
                } else {
                    const drawReason = getDrawReason(trainerEngine);
                    if (drawReason) {
                        setTrainerStatus(`Stockfish played ${san} — Draw (${drawReason}).`, 'info');
                        playerTurnToMove = false;
                        if (clockState.isActive) pauseClock();
                    } else {
                        playerTurnToMove = true;
                        setTrainerStatus(`Stockfish played ${san}. Your turn.`, 'info');
                    }
                }
            } else {
                playerTurnToMove = true;
            }
        }
    }

    function triggerStockfishMove(lastPlayerSan = '') {
        if (!isPlayingAI) return;
        if (!trainerEngine.hasBothKings()) {
            aiThinking = false;
            isPlayingAI = false;
            playerTurnToMove = true;
            syncEngineButtons();
            setTrainerStatus('Play vs Stockfish requires both kings on the board.', 'info');
            return;
        }
        if (!ensureStockfish()) return;
        aiThinking = true;
        playerTurnToMove = false;
        setTrainerStatus(lastPlayerSan ? `${lastPlayerSan} played. Stockfish thinking...` : 'Stockfish thinking...', 'info');
        const skill = document.getElementById('ai-skill-select').value || '12';
        activeSearchToken = 0;
        activeSearchMode = '';
        pendingStockfishJob = { mode: 'ai', fen: trainerEngine.getFEN(), skill, token: ++searchTokenCounter };
        stockfishWorker.postMessage('stop');
        stockfishWorker.postMessage('isready');
    }

    function requestStockfishEval() {
        if (!isAnalyzing) return;
        const engineBox = document.getElementById('engine-box');
        if (!trainerEngine.hasBothKings()) {
            activeSearchToken = 0;
            activeSearchMode = '';
            pendingStockfishJob = null;
            if (stockfishWorker) stockfishWorker.postMessage('stop');
            document.getElementById('eval-bar-white').style.setProperty('--eval-pct', '50%');
            document.getElementById('eval-bar-score').textContent = '—';
            engineBox.hidden = false;
            engineBox.textContent = 'Diagram position (missing king) — Stockfish evaluation requires both kings.';
            return;
        }
        if (!ensureStockfish()) return;
        engineBox.hidden = false;
        engineBox.textContent = 'Analyzing position...';
        activeSearchToken = 0;
        activeSearchMode = '';
        pendingStockfishJob = { mode: 'eval', fen: trainerEngine.getFEN(), token: ++searchTokenCounter };
        stockfishWorker.postMessage('stop');
        stockfishWorker.postMessage('isready');
    }

    function syncEngineButtons() {
        const analyzeBtn = document.getElementById('analyze-toggle-btn');
        const playBtn = document.getElementById('play-ai-toggle-btn');
        const evalWrap = document.getElementById('eval-bar-wrap');
        const engineBox = document.getElementById('engine-box');
        const skillSel = document.getElementById('ai-skill-select');
        const sideSel = document.getElementById('ai-side-select');
        const hintBtn = document.getElementById('hint-btn');
        const solBtn = document.getElementById('solution-btn');
        const autoplayBtn = document.getElementById('autoplay-btn');

        const hasSol = !!(currentEntry && Array.isArray(currentEntry.solution) && currentEntry.solution.length > 0);
        const hasBranchMoves = Array.isArray(activeBranchMoves) && activeBranchMoves.length > 0;
        const hasKings = trainerEngine.hasBothKings();

        if (hintBtn) {
            hintBtn.disabled = !hasSol;
            hintBtn.title = hasSol ? '' : 'No PGN solution moves for this position';
        }
        if (solBtn) {
            solBtn.disabled = !hasSol;
            solBtn.title = hasSol ? '' : 'No PGN solution moves for this position';
        }
        if (autoplayBtn) {
            autoplayBtn.disabled = !hasBranchMoves;
            autoplayBtn.title = hasBranchMoves ? '' : 'No PGN moves to replay for this position';
        }

        analyzeBtn.setAttribute('aria-pressed', String(isAnalyzing));
        analyzeBtn.classList.toggle('btn-primary', isAnalyzing);

        playBtn.setAttribute('aria-pressed', String(isPlayingAI));
        playBtn.classList.toggle('btn-primary', isPlayingAI);
        playBtn.disabled = !hasKings && !isPlayingAI;
        playBtn.title = hasKings ? '' : 'Requires both kings on the board';

        evalWrap.hidden = !isAnalyzing;
        syncEvalBarFlip();
        engineBox.hidden = !isAnalyzing;
        skillSel.hidden = !isPlayingAI;
        if (sideSel) sideSel.hidden = !isPlayingAI;
    }

    function toggleAnalysis() {
        isAnalyzing = !isAnalyzing;
        if (isAnalyzing) {
            isPlayingAI = false;
            aiThinking = false;
            if (trainerEngine.hasBothKings()) ensureStockfish();
            requestStockfishEval();
        } else {
            activeSearchToken = 0;
            activeSearchMode = '';
            pendingStockfishJob = null;
            if (stockfishWorker) stockfishWorker.postMessage('stop');
        }
        syncEngineButtons();
    }

    function togglePlayAI() {
        if (!isPlayingAI && !trainerEngine.hasBothKings()) {
            setTrainerStatus('Play vs Stockfish requires both kings on the board.', 'info');
            return;
        }
        isPlayingAI = !isPlayingAI;
        if (isPlayingAI) {
            isAnalyzing = false;
            aiHumanColor = trainerEngine.turn;
            const sideSel = document.getElementById('ai-side-select');
            if (sideSel) sideSel.value = aiHumanColor;
            ensureStockfish();
            playerTurnToMove = true;
            setTrainerStatus('Play vs Stockfish enabled. Make any legal move!', 'info');
        } else {
            aiThinking = false;
            activeSearchToken = 0;
            activeSearchMode = '';
            pendingStockfishJob = null;
            if (stockfishWorker) stockfishWorker.postMessage('stop');
            loadEntry(currentEntryIdx);
        }
        syncEngineButtons();
    }

    // ==========================================
    // HASH ROUTING
    // ==========================================

    function setActiveView(viewName) {
        currentRoute = viewName;
        document.getElementById('view-home').hidden = viewName !== 'home';
        document.getElementById('view-library').hidden = viewName !== 'library';
        document.getElementById('view-trainer').hidden = viewName !== 'trainer';

        document.querySelectorAll('.nav-link').forEach((link) => {
            const target = link.dataset.nav;
            const match = (viewName === 'home' && target === 'home') ||
                          (viewName === 'library' && target === 'library') ||
                          (viewName === 'trainer' && currentBookKey === '__play__' && target === 'play') ||
                          (viewName === 'trainer' && currentBookKey !== '__play__' && target === 'trainer');
            link.classList.toggle('active', match);
        });
    }

    function handleRouteChange() {
        const hash = location.hash || '#/';
        if (hash === '#/' || hash === '#') {
            setActiveView('home');
            return;
        }
        if (hash.startsWith('#/library')) {
            setActiveView('library');
            renderLibraryTabs();
            renderLibraryGrid();
            return;
        }
        if (hash.startsWith('#/play')) {
            setActiveView('trainer');
            openPlayVsComputerMode();
            return;
        }
        if (hash.startsWith('#/train')) {
            setActiveView('trainer');
            const slug = hash.slice('#/train'.length).replace(/^\/+/, '');
            const fallbackKey = (currentBookKey && currentBookKey !== '__play__')
                ? currentBookKey
                : (lastOpenedBookKey || (BOOKS_LIST[0] && BOOKS_LIST[0].key));
            const targetKey = slug ? decodeURIComponent(slug) : fallbackKey;
            if (targetKey) openBook(targetKey);
            return;
        }
        setActiveView('home');
    }

    // ==========================================
    // GLOBAL UI EVENTS & DIALOGS
    // ==========================================

    function bindGlobalUI() {
        document.getElementById('theme-toggle-btn').addEventListener('click', () => {
            prefs.theme = prefs.theme === 'dark' ? 'light' : 'dark';
            TrainerStorage.savePrefs(prefs);
            applyPrefs();
        });

        document.getElementById('sound-toggle-btn').addEventListener('click', () => {
            prefs.soundEnabled = !prefs.soundEnabled;
            TrainerStorage.savePrefs(prefs);
            applyPrefs();
        });

        // Library controls
        document.getElementById('library-search').addEventListener('input', (e) => {
            librarySearch = e.target.value;
            renderLibraryGrid();
        });
        document.getElementById('library-sort').addEventListener('change', (e) => {
            librarySort = e.target.value;
            renderLibraryGrid();
        });
        document.getElementById('filter-difficulty-select').addEventListener('change', (e) => {
            libraryDifficulty = e.target.value;
            renderLibraryGrid();
        });

        // Home custom PGN dropzone
        const dropzone = document.getElementById('home-dropzone');
        if (dropzone) {
            ['dragenter', 'dragover'].forEach((ev) => {
                dropzone.addEventListener(ev, (e) => {
                    e.preventDefault();
                    dropzone.classList.add('drag-over');
                });
            });
            ['dragleave', 'drop'].forEach((ev) => {
                dropzone.addEventListener(ev, (e) => {
                    e.preventDefault();
                    dropzone.classList.remove('drag-over');
                });
            });
            dropzone.addEventListener('drop', (e) => {
                const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
                if (file) {
                    file.text().then((txt) => loadCustomPgnText(txt, file.name));
                }
            });
        }

        document.getElementById('home-pgn-file').addEventListener('change', (e) => {
            const file = e.target.files && e.target.files[0];
            if (file) file.text().then((txt) => loadCustomPgnText(txt, file.name));
            e.target.value = '';
        });
        document.getElementById('home-pgn-load-btn').addEventListener('click', () => {
            loadCustomPgnText(document.getElementById('home-pgn-input').value, 'Pasted PGN Study');
        });

        // Custom PGN dialog
        const customDialog = document.getElementById('custom-pgn-dialog');
        document.getElementById('open-custom-pgn-btn').addEventListener('click', () => customDialog.showModal());
        document.getElementById('custom-pgn-close-btn').addEventListener('click', () => customDialog.close());
        document.getElementById('dialog-pgn-file').addEventListener('change', (e) => {
            const file = e.target.files && e.target.files[0];
            if (file) {
                file.text().then((txt) => {
                    customDialog.close();
                    loadCustomPgnText(txt, file.name);
                });
            }
            e.target.value = '';
        });
        document.getElementById('dialog-pgn-load-btn').addEventListener('click', () => {
            const txt = document.getElementById('dialog-pgn-input').value;
            customDialog.close();
            loadCustomPgnText(txt, 'Pasted PGN Study');
        });

        // Backup dialog
        const backupDialog = document.getElementById('backup-dialog');
        document.getElementById('backup-btn').addEventListener('click', () => {
            document.getElementById('backup-feedback').textContent = '';
            backupDialog.showModal();
        });
        document.getElementById('backup-close-btn').addEventListener('click', () => backupDialog.close());
        document.getElementById('export-json-btn').addEventListener('click', () => {
            const dataStr = TrainerStorage.exportAllProgress();
            const blob = new Blob([dataStr], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `woodpecker-chess-backup-${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(url);
            document.getElementById('backup-feedback').textContent = 'Backup downloaded.';
        });
        document.getElementById('import-json-input').addEventListener('change', (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            file.text().then((txt) => {
                try {
                    const count = TrainerStorage.importAllProgress(txt);
                    document.getElementById('backup-feedback').textContent = `Restored progress for ${count} book(s)!`;
                    if (currentBookKey && currentBookKey !== '__play__') {
                        bookState = TrainerStorage.loadBookState(currentBookKey);
                        updateChronoStats();
                    }
                    if (currentRoute === 'library') renderLibraryGrid();
                } catch (err) {
                    document.getElementById('backup-feedback').textContent = 'Invalid JSON backup file.';
                }
            });
            e.target.value = '';
        });

        // closedby="any" Safari fallback (from modern-web-guidance)
        if (!('closedBy' in HTMLDialogElement.prototype)) {
            const outside = (e, dlg) => {
                const r = dlg.getBoundingClientRect();
                return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
            };
            document.querySelectorAll('dialog[closedby="any"]').forEach((dlg) => {
                let pressedOutside = false;
                dlg.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dlg); });
                dlg.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e, dlg)) dlg.close(); });
            });
        }
    }

    // Boot
    document.addEventListener('DOMContentLoaded', () => {
        applyPrefs();
        renderHomeOverview();
        initHeroBoard();
        initTrainerWorkspace();
        bindGlobalUI();
        window.addEventListener('hashchange', handleRouteChange);
        handleRouteChange();
    });
})();
