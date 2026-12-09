const fs = require('fs');
const path = require('path');

global.window = global;
require('./js/chess-engine.js');
require('./data/books_list.js');

const { ChessEngine } = global;
const books = global.CHESS_BOOKS_LIST;
const engine = new ChessEngine();

let totalEntries = 0;
let totalMoves = 0;
let failedMoves = 0;
let failedTreeMoves = 0;

function verifyTreeNodes(nodes, branchEngine, bookKey, entryId) {
    if (!Array.isArray(nodes)) return;
    for (const node of nodes) {
        if (Array.isArray(node.v)) {
            for (const varLine of node.v) {
                const varEngine = branchEngine.clone();
                verifyTreeNodes(varLine, varEngine, bookKey, entryId);
            }
        }
        const m = branchEngine.makeMoveUCI(node.u);
        if (!m) {
            failedTreeMoves++;
            console.error(`FAIL tree move in ${bookKey} #${entryId}: ${node.u} on ${branchEngine.getFEN()}`);
            break;
        }
    }
}

for (const meta of books) {
    const filePath = path.join(__dirname, 'data', `${meta.key}.js`);
    require(filePath);
    const entries = global.CHESS_BOOKS[meta.key];
    if (!Array.isArray(entries)) {
        throw new Error(`Missing array for book ${meta.key}`);
    }

    for (const entry of entries) {
        totalEntries++;
        if (!engine.loadFEN(entry.fen)) {
            failedMoves++;
            console.error(`FAIL FEN in ${meta.key} #${entry.id}: ${entry.fen}`);
            continue;
        }
        for (const uci of entry.solution) {
            totalMoves++;
            const mv = engine.makeMoveUCI(uci);
            if (!mv) {
                failedMoves++;
                console.error(`FAIL mainline move in ${meta.key} #${entry.id}: ${uci} on ${engine.getFEN()}`);
                break;
            }
        }
        if (entry.tree) {
            const treeEngine = new ChessEngine(entry.fen);
            verifyTreeNodes(entry.tree, treeEngine, meta.key, entry.id);
        }
    }
    // Free memory between huge books
    delete global.CHESS_BOOKS[meta.key];
}

console.log(`Validated ${books.length} books | ${totalEntries} entries | ${totalMoves} mainline moves | failedMain=${failedMoves} | failedTree=${failedTreeMoves}`);
if (failedMoves > 0 || failedTreeMoves > 0) {
    process.exit(1);
}
