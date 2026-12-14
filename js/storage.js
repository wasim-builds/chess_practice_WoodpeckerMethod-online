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
        const dump = { version: 2, exportedAt: new Date().toISOString(), prefs: loadPrefs(), books: {}, achievements: getAchievements() };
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
        if (parsed.achievements) {
            try {
                localStorage.setItem(ACHIEVEMENTS_KEY, JSON.stringify(parsed.achievements));
            } catch {}
        }
        let count = 0;
        for (const [bookKey, state] of Object.entries(parsed.books)) {
            saveBookState(bookKey, state);
            count++;
        }
        return count;
    }

    const ACHIEVEMENTS_KEY = 'chess_trainer_achievements';

    const ACHIEVEMENT_DEFS = [
        { id: 'first_solve', name: 'First Blood', desc: 'Solve your first puzzle', icon: '🎯', requirement: 1 },
        { id: 'streak_5', name: 'On Fire', desc: 'Get a 5-puzzle winning streak', icon: '🔥', requirement: 5 },
        { id: 'streak_10', name: 'Unstoppable', desc: 'Get a 10-puzzle winning streak', icon: '⚡', requirement: 10 },
        { id: 'streak_25', name: 'Grandmaster', desc: 'Get a 25-puzzle winning streak', icon: '👑', requirement: 25 },
        { id: 'solve_10', name: 'Warm Up', desc: 'Solve 10 puzzles total', icon: '🌱', requirement: 10 },
        { id: 'solve_50', name: 'Dedicated', desc: 'Solve 50 puzzles total', icon: '💪', requirement: 50 },
        { id: 'solve_100', name: 'Century', desc: 'Solve 100 puzzles total', icon: '🏆', requirement: 100 },
        { id: 'solve_500', name: 'Puzzle Master', desc: 'Solve 500 puzzles total', icon: '⭐', requirement: 500 },
        { id: 'solve_1000', name: 'Legend', desc: 'Solve 1000 puzzles total', icon: '💎', requirement: 1000 },
        { id: 'cycle_5', name: 'Cycle Complete', desc: 'Complete 5 training cycles', icon: '🔄', requirement: 5 },
        { id: 'cycle_25', name: 'Marathon', desc: 'Complete 25 training cycles', icon: '🏃', requirement: 25 },
        { id: 'perfect_cycle', name: 'Perfect Cycle', desc: 'Solve all puzzles in a cycle without hints', icon: '💯', requirement: 1 }
    ];

    function getAchievements() {
        try {
            const raw = localStorage.getItem(ACHIEVEMENTS_KEY);
            return raw ? JSON.parse(raw) : {};
        } catch {
            return {};
        }
    }

    function unlockAchievement(id) {
        const achievements = getAchievements();
        if (achievements[id]) return false; // Already unlocked
        
        const def = ACHIEVEMENT_DEFS.find(a => a.id === id);
        if (!def) return false;
        
        achievements[id] = { unlockedAt: new Date().toISOString() };
        try {
            localStorage.setItem(ACHIEVEMENTS_KEY, JSON.stringify(achievements));
            return true;
        } catch {
            return false;
        }
    }

    function getTotalSolved() {
        const summary = getAllBookProgressSummary();
        return Object.values(summary).reduce((sum, b) => sum + (b.solved || 0), 0);
    }

    function getTotalCycles() {
        const summary = getAllBookProgressSummary();
        return Object.values(summary).reduce((sum, b) => sum + (b.cycle || 0) - 1, 0);
    }

    function checkAndUnlockAchievements() {
        const achievements = getAchievements();
        const totalSolved = getTotalSolved();
        const totalCycles = getTotalCycles();
        
        // Check solve-based achievements
        const solveChecks = [
            { id: 'first_solve', threshold: 1 },
            { id: 'solve_10', threshold: 10 },
            { id: 'solve_50', threshold: 50 },
            { id: 'solve_100', threshold: 100 },
            { id: 'solve_500', threshold: 500 },
            { id: 'solve_1000', threshold: 1000 }
        ];
        
        for (const check of solveChecks) {
            if (!achievements[check.id] && totalSolved >= check.threshold) {
                unlockAchievement(check.id);
            }
        }
        
        // Cycle achievements
        if (!achievements['cycle_5'] && totalCycles >= 5) unlockAchievement('cycle_5');
        if (!achievements['cycle_25'] && totalCycles >= 25) unlockAchievement('cycle_25');
        
        return achievements;
    }

    global.TrainerStorage = {
        loadBookState,
        saveBookState,
        loadPrefs,
        savePrefs,
        getAllBookProgressSummary,
        exportAllProgress,
        importAllProgress,
        defaultBookState,
        getAchievements,
        unlockAchievement,
        getTotalSolved,
        getTotalCycles,
        checkAndUnlockAchievements,
        ACHIEVEMENT_DEFS
    };
})(typeof window !== 'undefined' ? window : globalThis);
