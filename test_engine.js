const assert = require('assert');
const fs = require('fs');
const path = require('path');

global.window = global;
require('./js/chess-engine.js');

const { ChessEngine, PGNParser } = global;

// 1. Rook capture clears opponent castling rights
{
    const e = new ChessEngine('r3k2r/8/8/8/8/8/7Q/R3K2R w KQkq - 0 1');
    const m = e.moveFromSAN('Qxh8');
    assert(m, 'Qxh8 must be legal');
    e.makeMoveInternal(m);
    assert.strictEqual(e.castling.b.k, false, 'Capturing rook on h8 must clear black kingside castling');
    assert.strictEqual(e.castling.b.q, true, 'Black queenside castling remains');
    e.undoMoveInternal();
    assert.strictEqual(e.castling.b.k, true, 'Undo restores black kingside castling');
}

// 2. En passant move, capture state, and FEN roundtrip
{
    const e = new ChessEngine('rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2');
    const epMove = e.moveFromSAN('exd6');
    assert(epMove && epMove.type === 'ep', 'exd6 must be en passant');
    assert.strictEqual(e.moveToSAN(epMove), 'exd6');
    e.makeMoveInternal(epMove);
    assert.strictEqual(e.board[e.algebraicToSquare('d5')], null, 'Captured pawn on d5 removed');
    assert.strictEqual(e.half_moves, 0, 'Pawn capture resets halfmove clock');
    assert.strictEqual(e.move_number, 2, 'White move keeps move_number at 2');
}

// 3. Underpromotion round-trip
{
    const e = new ChessEngine('3q4/4Pk2/8/8/8/8/8/4K3 w - - 0 1');
    const m = e.moveFromUCI('e7d8n');
    assert(m && m.promotion === 'n', 'Underpromotion to knight must be legal');
    assert.strictEqual(e.moveToSAN(m), 'exd8=N+');
    e.makeMoveInternal(m);
    assert.strictEqual(e.board[e.algebraicToSquare('d8')].type, 'n');
}

// 4. Castling check constraints (cannot castle out of, through, or into check)
{
    const e = new ChessEngine('4k3/8/8/8/8/2r5/8/R3K2R w KQ - 0 1');
    const ucis = e.generateLegalMoves().map((m) => e.moveToUCI(m));
    assert(!ucis.includes('e1c1'), 'Cannot castle queenside through c1 check');
    assert(ucis.includes('e1g1'), 'Kingside castling still legal');
}

// 5. Client-side PGN parser with comments, [%cal], [%csl], and variations
{
    const samplePgn = `[Event "Test Repertoire"]
[White "Chapter 1"]
[Black "Sicilian"]
[ECO "B50"]

1. e4 c5 2. Nf3 {Main move [%cal Gf3e5][%csl Gd5]} d6 (2... Nc6 3. Bb5 $1 {Rossolimo}) 3. d4 cxd4 4. Nxd4 *`;
    const parsed = PGNParser.parsePGN(samplePgn);
    assert.strictEqual(parsed.length, 1);
    assert.deepStrictEqual(parsed[0].solution, ['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4']);
    assert(parsed[0].tree[2].c.includes('Main move'));
    assert.deepStrictEqual(parsed[0].tree[2].a, ['Gf3e5']);
    assert.deepStrictEqual(parsed[0].tree[2].sq, ['Gd5']);
    assert.strictEqual(parsed[0].tree[3].v[0][0].u, 'b8c6');
    assert.strictEqual(parsed[0].tree[3].v[0][1].u, 'f1b5');
}

// 6. FIDE draw rules: 50-move rule, threefold repetition, insufficient material
{
    const e50 = new ChessEngine('4k3/8/8/8/8/8/8/4K2R w - - 100 60');
    assert.strictEqual(e50.isFiftyMoveRule(), true, 'Halfmove clock >= 100 triggers 50-move rule');
    assert.strictEqual(e50.isDraw(), true);

    const eInsuff = new ChessEngine('4k3/8/8/8/8/8/5B2/4K3 w - - 0 1');
    assert.strictEqual(eInsuff.isInsufficientMaterial(), true, 'K+B vs K is insufficient material');
    assert.strictEqual(eInsuff.isDraw(), true);

    const eSameB = new ChessEngine('4k2b/8/8/8/8/8/5B2/4K3 w - - 0 1');
    assert.strictEqual(eSameB.isInsufficientMaterial(), true, 'K+B vs K+B same color bishops (h8 & f2) is insufficient');

    const eOppB = new ChessEngine('4k1b1/8/8/8/8/8/5B2/4K3 w - - 0 1');
    assert.strictEqual(eOppB.isInsufficientMaterial(), false, 'K+B vs K+B opposite color bishops (g8 & f2) is NOT insufficient');

    const eRep = new ChessEngine(global.CHESS_STARTING_FEN);
    for (let i = 0; i < 2; i++) {
        assert(eRep.makeMoveUCI('g1f3'));
        assert(eRep.makeMoveUCI('g8f6'));
        assert(eRep.makeMoveUCI('f3g1'));
        assert(eRep.makeMoveUCI('f6g8'));
    }
    assert.strictEqual(eRep.isThreefoldRepetition(), true, '3x repeated start position triggers threefold repetition');
    assert.strictEqual(eRep.isDraw(), true);
}

// 7. PGNParser edge cases: CR line endings, attached NAG e4$1, e.p., multi-game without Event first
{
    const trickyPgn = '[White "A"]\r[Black "B"]\r\r1. e4$1 d5 2. exd5 Qxd5 *\r\r[White "C"]\r[Black "D"]\r[FEN "rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2"]\r\r(2. d4 {Alt}) 2... exd6e.p. *\r';
    const parsed = PGNParser.parsePGN(trickyPgn);
    assert.strictEqual(parsed.length, 2, 'Must split multi-game PGN even when [White] precedes [Event]');
    assert.deepStrictEqual(parsed[0].solution, ['e2e4', 'd7d5', 'e4d5', 'd8d5']);
    assert.deepStrictEqual(parsed[0].tree[0].n, ['!']);
    assert.deepStrictEqual(parsed[1].solution, ['e5d6']);
    assert(parsed[1].intro && parsed[1].intro.includes('Alt'), 'Root leading variation captured into intro');
}

// 8. King-presence check for diagram positions vs real games
{
    const full = new ChessEngine(global.CHESS_STARTING_FEN);
    assert.strictEqual(full.hasBothKings(), true, 'Starting position has both kings');

    const diagram = new ChessEngine('8/pp3ppp/8/3p4/2pP4/6P1/PP2PP1P/8 w - - 0 1');
    assert.strictEqual(diagram.hasBothKings(), false, 'Pawn-structure diagram lacks both kings');

    const oneKing = new ChessEngine('4k3/8/8/8/8/8/8/8 w - - 0 1');
    assert.strictEqual(oneKing.hasBothKings(), false, 'Missing white king returns false');
}

console.log('All ChessEngine & PGNParser unit tests passed!');
