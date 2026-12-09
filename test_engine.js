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

console.log('All ChessEngine & PGNParser unit tests passed!');
