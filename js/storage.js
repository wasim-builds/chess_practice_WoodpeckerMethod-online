/**
 * LocalStorage & JSON Backup/Restore Persistence for Woodpecker Training
 */
(function (global) {
    'use strict';

    const STATE_PREFIX = 'chess_woodpecker_state_';
    const PREFS_KEY = 'chess_trainer_prefs_v2';

    const DEFAULT_PREFS = {
        theme: 'dark',
        boardColor: 'walnut',
        soundEnabled: true,
        repertoireSide: 'auto' // 'auto', 'w', 'b', 'study'
    };

    function defaultBookState() {
        return {
            currentPuzzleIndex: 0,
            puzzleStatuses: {}, // { [id]: 'solved' | 'solved_with_hint' | 'failed' }
            cycle: 1,
            cycleTimeMs: 0,
            cycleHistory: [] // [{ cycle, timeMs, solved, total, accuracy, date }]
        };
    }

    function loadBookState(bookKey) {
        try {
            const raw = localStorage.getItem(STATE_PREFIX + bookKey);
            if (!raw) return defaultBookState();
            const parsed = JSON.parse(raw);
            return {
                ...defaultBookState(),
                ...parsed,
                puzzleStatuses: parsed.puzzleStatuses || {},
                cycleHistory: Array.isArray(parsed.cycleHistory) ? parsed.cycleHistory : []
            };
        } catch {
            return defaultBookState();
        }
    }

    function saveBookState(bookKey, state) {
        try {
            localStorage.setItem(STATE_PREFIX + bookKey, JSON.stringify(state));
        } catch (err) {
            console.warn('Could not save book state:', err);
        }
    }

    function loadPrefs() {
        try {
            const raw = localStorage.getItem(PREFS_KEY);
            const legacyTheme = localStorage.getItem('theme');
            const legacyBoard = localStorage.getItem('board_color');
            const legacySound = localStorage.getItem('chess_sound_enabled');
            const base = { ...DEFAULT_PREFS };
            if (legacyTheme === 'light' || legacyTheme === 'dark') base.theme = legacyTheme;
            if (legacyBoard) base.boardColor = legacyBoard === 'green' ? 'emerald' : legacyBoard;
            if (legacySound !== null) base.soundEnabled = legacySound !== 'false';
            if (!raw) return base;
            return { ...base, ...JSON.parse(raw) };
        } catch {
            return { ...DEFAULT_PREFS };
        }
    }

    function savePrefs(prefs) {
        try {
            localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
        } catch {
            // ignore quota errors
        }
    }

    function getAllBookProgressSummary() {
        const summary = {};
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.startsWith(STATE_PREFIX)) {
                    const bookKey = k.slice(STATE_PREFIX.length);
                    const state = loadBookState(bookKey);
                    const values = Object.values(state.puzzleStatuses);
                    const solved = values.filter((v) => v === 'solved' || v === 'solved_with_hint').length;
                    const failed = values.filter((v) => v === 'failed').length;
                    summary[bookKey] = {
                        solved,
                        failed,
                        attempted: values.length,
                        cycle: state.cycle || 1,
                        cycleTimeMs: state.cycleTimeMs || 0
                    };
                }
            }
        } catch {
            // ignore
        }
        return summary;
    }

    function exportAllProgress() {
        const dump = { version: 2, exportedAt: new Date().toISOString(), prefs: loadPrefs(), books: {} };
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i);
                if (k && k.startsWith(STATE_PREFIX)) {
                    dump.books[k.slice(STATE_PREFIX.length)] = JSON.parse(localStorage.getItem(k));
                }
            }
        } catch {
            // ignore
        }
        return JSON.stringify(dump, null, 2);
    }

    function importAllProgress(jsonStr) {
        const parsed = JSON.parse(jsonStr);
        if (!parsed || typeof parsed !== 'object' || !parsed.books) {
            throw new Error('Invalid Woodpecker backup file');
        }
        if (parsed.prefs) savePrefs(parsed.prefs);
        let count = 0;
        for (const [bookKey, state] of Object.entries(parsed.books)) {
            saveBookState(bookKey, state);
            count++;
        }
        return count;
    }

    global.TrainerStorage = {
        loadBookState,
        saveBookState,
        loadPrefs,
        savePrefs,
        getAllBookProgressSummary,
        exportAllProgress,
        importAllProgress,
        defaultBookState
    };
})(typeof window !== 'undefined' ? window : globalThis);
