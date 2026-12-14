#!/usr/bin/env python3
"""
Compile & validate all unique PGN collections from the local repo and
/home/wasim/Documents/chess books into lazy-loaded JS modules under data/.
"""
import chess
import chess.pgn
import glob
import hashlib
import io
import json
import os
import re

REPO_DIR = os.path.dirname(os.path.abspath(__file__))
CHESS_BOOKS_DIR = "/home/wasim/Documents/chess books"
DATA_DIR = os.path.join(REPO_DIR, "data")
STARTING_FEN_PREFIX = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR"
STARTING_FEN = STARTING_FEN_PREFIX + " w KQkq - 0 1"

os.makedirs(DATA_DIR, exist_ok=True)

NAG_MAP = {
    1: "!",
    2: "?",
    3: "!!",
    4: "??",
    5: "!?",
    6: "?!",
    7: "□",
    10: "=",
    13: "∞",
    14: "⩲",
    15: "⩱",
    16: "±",
    17: "∓",
    18: "+-",
    19: "-+",
    22: "⨀",
    32: "⟳",
    36: "↑",
    40: "→",
    44: "=∞",
    132: "⇆",
    140: "∆",
    146: "N",
}

EXPLICIT_TITLES = {
    "ELJANO~1": ("GM Pavel Eljanov — Anti-1.d4 Sidelines (Veresov-Richter)", "GM Pavel Eljanov", "repertoire"),
    "ORModernBenoni": ("Modern Benoni Repertoire", "Chess Opening Study", "repertoire"),
    "The_Chess_Tacti_Detection_Worbook": ("The Chess Tactics Detection Workbook", "Tactics Workbook", "tactics"),
    "Don’t Panic  A Chess Master’s Guide to Calculation": ("Don't Panic: A Chess Master's Guide to Calculation", "Calculation Course", "woodpecker"),
    "Quintiliano,_Renato_Solid_Repertoire_against_1_d4_Slav_Defence_Part (1)": ("IM Renato Quintiliano — Solid Repertoire vs 1.d4 Slav Defence (Part 1)", "IM Renato Quintiliano", "repertoire"),
    "Quintiliano,_Renato_Solid_Repertoire_against_1_d4_Slav_Defence_Part": ("IM Renato Quintiliano — Solid Repertoire vs 1.d4 Slav Defence (Part 2)", "IM Renato Quintiliano", "repertoire"),
    "Roiz,_Michael_Complete_Repertoire_for_White_after_1_c4_e5_2_g3_Part": ("GM Michael Roiz — Complete Repertoire for White after 1.c4 e5 2.g3 (Part 1)", "GM Michael Roiz", "repertoire"),
    "Roiz,_Michael_Complete_Repertoire_for_White_after_1_c4_e5_2_g3_Part (2)": ("GM Michael Roiz — Complete Repertoire for White after 1.c4 e5 2.g3 (Part 2)", "GM Michael Roiz", "repertoire"),
    "Smith A. - The Woodpecker Method 2 (2024) quiz": ("Smith A. — The Woodpecker Method 2 (2024)", "GM Axel Smith", "woodpecker"),
    "4560 Chess Endgames (Konemann1999) - Laszlo Polgar": ("4,560 Chess Endgames — László Polgar", "László Polgar", "endgames"),
    "Learn_from_Magnus_Carlsen_-_Endgame_Technique": ("Learn from Magnus Carlsen — Endgame Technique", "Endgame Study", "endgames"),
    "1300 Annotated Games of R.Fischer": ("1,300 Annotated Games of Bobby Fischer", "Bobby Fischer", "games"),
    "2500 Annotated Games of M.Tal": ("2,500 Annotated Games of Mikhail Tal", "Mikhail Tal", "games"),
    "J. Polgar 2000 Annotated Games": ("Judit Polgár — 2,000 Annotated Games", "GM Judit Polgár", "games"),
    "Polgar- 200 Mate_combinations": ("László Polgár — 200 Mate Combinations", "László Polgar", "tactics"),
    "303 Tricky Chess Puzzles - Unknown": ("303 Tricky Chess Puzzles", "Curated Collection", "tactics"),
    "Craig_Pritchett_-_Chess_for_Rookies": ("Craig Pritchett — Chess for Rookies", "IM Craig Pritchett", "tactics"),
    "CT-ART_3_0": ("CT-ART 3.0 — Chess Tactics", "Convekta", "tactics"),
    "CT-ART_4_0": ("CT-ART 4.0 — Chess Tactics", "Convekta", "tactics"),
    "CT-Art_6_0_Chess_Tactics": ("CT-ART 6.0 — Chess Tactics", "Convekta", "tactics"),
    "Lifetime_Repertoires_Shankland's_1_e4_–_Part_1_Caro_Kann,_French": ("GM Sam Shankland — Lifetime Repertoires: 1.e4 (Part 1: Caro-Kann & French)", "GM Sam Shankland", "repertoire"),
    "GM_Repertoire_against_the_Slav_Part_1_Classical_Slav_by_GM_Davorin": ("GM Davorin Kuljasevic — Classical Slav Repertoire (Part 1)", "GM Davorin Kuljasevic", "repertoire"),
    "GM_Repertoire_against_the_Slav_Part_2_Fight_the_Semi_Slav_by_GM": ("GM Davorin Kuljasevic — Fight the Semi-Slav (Part 2)", "GM Davorin Kuljasevic", "repertoire"),
    "GM_Repertoire_against_the_Slav_Part_3_Squeeze_the_Chebanenko_Slav": ("GM Davorin Kuljasevic — Squeeze the Chebanenko Slav (Part 3)", "GM Davorin Kuljasevic", "repertoire"),
    "The_Unbreakable_Petroff_Caruana's_Complete_Repertoire_vs_1_e4_Chessable": ("GM Fabiano Caruana — The Unbreakable Petroff vs 1.e4", "GM Fabiano Caruana", "repertoire"),
    "Anti-Sicilian Repertoire - 2...e6 and Sidelines": ("Anti-Sicilian Repertoire — 2...e6 and Sidelines", "Opening Repertoire", "repertoire"),
    "Complete Scotch Repertoire - Robert Ris": ("Complete Scotch Repertoire — IM Robert Ris", "IM Robert Ris", "repertoire"),
    "Yates Variation and Anti - Marshall - Repertoire for White": ("Yates Variation & Anti-Marshall — Repertoire for White", "Opening Repertoire", "repertoire"),
    "Marin's Solution to 1.Nf3 - Part 1": ("GM Mihail Marin — Solution to 1.Nf3 (Part 1)", "GM Mihail Marin", "repertoire"),
    "Marins_Solution_to_1_Nf3_-_Part_2": ("GM Mihail Marin — Solution to 1.Nf3 (Part 2)", "GM Mihail Marin", "repertoire"),
    "Marins_Solution_to_1_Nf3_-_Part_3": ("GM Mihail Marin — Solution to 1.Nf3 (Part 3)", "GM Mihail Marin", "repertoire"),
}


def get_node_comment(node):
    comments = getattr(node, "comments", None)
    if comments:
        return " ".join(c for c in comments if c)
    return getattr(node, "comment", "") or ""


def tree_has_metadata(nodes):
    for n in nodes or []:
        if "c" in n or "v" in n or "n" in n or "a" in n or "sq" in n:
            return True
    return False


def tree_has_comments(nodes):
    for n in nodes or []:
        if "c" in n:
            return True
        for v_line in n.get("v", []):
            if tree_has_comments(v_line):
                return True
    return False


def clean_comment(raw):
    if not raw:
        return "", [], []
    arrows = []
    squares = []

    def grab_cal(m):
        for tok in m.group(1).split(","):
            t = tok.strip()
            if len(t) >= 5:
                arrows.append(t)
        return ""

    def grab_csl(m):
        for tok in m.group(1).split(","):
            t = tok.strip()
            if len(t) >= 3:
                squares.append(t)
        return ""

    cleaned = re.sub(r"\[%cal\s+([^\]]+)\]", grab_cal, raw, flags=re.IGNORECASE)
    cleaned = re.sub(r"\[%csl\s+([^\]]+)\]", grab_csl, cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\[%(?:evp|emt|clk|eval|c_effect|mdl|t|book|vis)[^\]]*\]", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"@@HeaderStart@@(.*?)@@HeaderEnd@@", r"\1 — ", cleaned, flags=re.DOTALL)
    cleaned = cleaned.replace("@@StartBlockQuote@@", "“").replace("@@EndBlockQuote@@", "”")
    cleaned = re.sub(r"@@[A-Za-z0-9_]+@@", "", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned, arrows, squares


def detect_category(key, name):
    low = (key + " " + name).lower()
    if "woodpecker" in low or "don't panic" in low or "don’t panic" in low or "calculation" in low:
        return "woodpecker"
    if "endgame" in low:
        return "endgames"
    if any(k in low for k in [
        "ct-art", "alanb", "tactic", "tacti", "puzzle", "mate", "erwich", "schloss", "rookies"
    ]):
        return "tactics"
    if any(k in low for k in [
        "repertoire", "catalan", "bogo", "owen", "sicilian", "french", "caro", "slav",
        "gruenfeld", "benoni", "petroff", "berlin", "scotch", "rauzer", "rossolimo",
        "yates", "nimzo", "italian", "english", "benko", "kan", "taimanov", "scheveningen",
        "makagonov", "solution to 1.nf3", "1_nf3", "1_c4", "1_d4", "1_e4", "opening trends",
        "first_steps", "first steps", "queens gambit", "eljanov", "ruy_lopez"
    ]):
        return "repertoire"
    return "games"


def clean_display_name(book_key):
    if book_key in EXPLICIT_TITLES:
        return EXPLICIT_TITLES[book_key]
    name = book_key.replace("_", " ").replace("amp amp", "&")
    name = re.sub(r"\s+", " ", name).strip()
    name = re.sub(r",\s*", ", ", name)
    name = re.sub(r"\s+\(\d+\)$", "", name).strip()

    author = ""
    if " by " in name:
        author = name.split(" by ", 1)[1].strip()
    elif re.match(r"^(GM|IM|FM)\s+[A-Z][a-z]+\s+[A-Z][a-z]+", name):
        m = re.match(r"^((?:GM|IM|FM)\s+[A-Z][a-z]+\s+[A-Z][a-z]+)", name)
        if m:
            author = m.group(1)
    elif re.match(r"^([A-Z][a-z]+,\s*[A-Z][a-z]+)\b", name):
        m = re.match(r"^([A-Z][a-z]+,\s*[A-Z][a-z]+)\b", name)
        if m:
            last, first = [x.strip() for x in m.group(1).split(",", 1)]
            author = f"{first} {last}"
    elif " - " in name:
        parts = name.split(" - ", 1)
        if len(parts[0]) <= 36 and "repertoire" not in parts[0].lower():
            author = parts[0].strip()
    elif name.startswith("AlanB"):
        author = "AlanB"
    elif name.startswith("Frank Erwich"):
        author = "FM Frank Erwich"
    elif name.startswith("David Schloss"):
        author = "David Schloss"

    cat = detect_category(book_key, name)
    return name, author, cat


def split_pgn_chunks(text):
    text = text.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n")
    lines = text.split("\n")
    chunks = []
    cur = []
    seen_movetext = False
    tag_re = re.compile(r'^\s*\[[A-Za-z0-9_]+\s+"[^"]*"\]\s*$')
    for line in lines:
        if tag_re.match(line):
            if seen_movetext:
                c = "\n".join(cur).strip()
                if c:
                    chunks.append(c)
                cur = [line]
                seen_movetext = False
                continue
        elif line.strip() != "":
            seen_movetext = True
        cur.append(line)
    if cur:
        c = "\n".join(cur).strip()
        if c:
            chunks.append(c)
    return chunks


def normalize_chunk(chunk):
    lines = chunk.split("\n")
    hdrs = []
    body = []
    in_body = False
    for line in lines:
        if not in_body and re.match(r'^\s*\[[A-Za-z0-9_]+\s+"[^"]*"\]\s*$', line):
            hdrs.append(line.strip())
        elif not in_body and line.strip() == "":
            continue
        else:
            in_body = True
            s = line.strip()
            if s:
                body.append(s)

    movetext = " ".join(body)
    # Fix '1 ...Qc2+' -> '1... Qc2+' and '++' checkmate -> '#'
    movetext = re.sub(r"(\d+)\s+\.\.\.", r"\1...", movetext)
    movetext = re.sub(r"\+\+", "#", movetext)

    # Extract leading root variation '( ... )' before first mainline move (e.g., Don't Panic Vicent 03)
    leading_intro = ""
    if movetext.startswith("("):
        depth = 0
        end_idx = -1
        in_brace = False
        for idx, ch in enumerate(movetext):
            if ch == "{":
                in_brace = True
            elif ch == "}":
                in_brace = False
            elif not in_brace:
                if ch == "(":
                    depth += 1
                elif ch == ")":
                    depth -= 1
                    if depth == 0:
                        end_idx = idx
                        break
        if end_idx != -1:
            lead_block = movetext[1:end_idx].strip()
            # Keep text inside comments/moves cleanly as intro context
            lead_clean = re.sub(r"\{([^}]*)\}", r"\1", lead_block)
            leading_intro = re.sub(r"\s+", " ", lead_clean).strip()
            movetext = movetext[end_idx + 1:].strip()

    return "\n".join(hdrs) + "\n\n" + (movetext or "*"), leading_intro


def serialize_tree(game_node, board, max_depth=80):
    """Walk python-chess GameNode tree and validate every single move against board."""
    nodes = []
    cur = game_node
    depth = 0
    while cur.variations and depth < max_depth:
        main_child = cur.variations[0]
        move = main_child.move
        if move not in board.legal_moves:
            break

        san = board.san(move)
        uci = move.uci()

        node_obj = {"u": uci, "s": san}
        raw_comm = get_node_comment(main_child)
        comm, arrows, squares = clean_comment(raw_comm)
        if comm:
            node_obj["c"] = comm
        if arrows:
            node_obj["a"] = arrows
        if squares:
            node_obj["sq"] = squares

        nags = [NAG_MAP[n] for n in sorted(getattr(main_child, "nags", set())) if n in NAG_MAP]
        if nags:
            node_obj["n"] = nags

        # Side variations branching at cur (alternatives to main_child)
        if len(cur.variations) > 1:
            alt_lines = []
            for alt in cur.variations[1:]:
                if alt.move not in board.legal_moves:
                    continue
                alt_board = board.copy()
                alt_san = alt_board.san(alt.move)
                alt_uci = alt.move.uci()
                alt_node = {"u": alt_uci, "s": alt_san}
                ac, aa, asq = clean_comment(get_node_comment(alt))
                if ac:
                    alt_node["c"] = ac
                if aa:
                    alt_node["a"] = aa
                if asq:
                    alt_node["sq"] = asq
                anags = [NAG_MAP[n] for n in sorted(getattr(alt, "nags", set())) if n in NAG_MAP]
                if anags:
                    alt_node["n"] = anags
                alt_board.push(alt.move)
                rest = serialize_tree(alt, alt_board, max_depth=35)
                alt_lines.append([alt_node] + rest)
            if alt_lines:
                node_obj["v"] = alt_lines

        board.push(move)
        nodes.append(node_obj)
        cur = main_child
        depth += 1

    return nodes


def parse_woodpecker_2(pgn_file):
    with open(pgn_file, "r", encoding="utf-8", errors="ignore") as f:
        text = f.read().lstrip("\ufeff").replace("\r\n", "\n")

    games_raw = re.split(r"\n(?=\[Event )", text)
    games_by_black = {}
    for g in games_raw:
        b_m = re.search(r'\[Black "([^"]*)"\]', g)
        if b_m:
            b = b_m.group(1)
            if b in games_by_black:
                if isinstance(games_by_black[b], list):
                    games_by_black[b].append(g)
                else:
                    games_by_black[b] = [games_by_black[b], g]
            else:
                games_by_black[b] = g

    entries = []
    current_id = 1

    def parse_single_wp(raw, category_override=None):
        fixed, _ = normalize_chunk(raw)
        g = chess.pgn.read_game(io.StringIO(fixed))
        if not g:
            return None
        fen = g.headers.get("FEN", STARTING_FEN)
        board = chess.Board(fen)
        if not board.is_valid():
            board.castling_rights = board.clean_castling_rights()
            fen = board.fen()
        tree = serialize_tree(g, board)
        solution = [n["u"] for n in tree]
        if not solution:
            return None
        event = category_override or g.headers.get("Event", f"Exercise {current_id}")
        item = {
            "id": current_id,
            "fen": fen,
            "solution": solution,
            "category": event,
            "annotator": g.headers.get("Annotator", ""),
            "type": "puzzle",
        }
        if tree_has_metadata(tree):
            item["tree"] = tree
        return item

    for i in range(1, 1001):
        sol_key = f"solution ex {i}"
        if sol_key in games_by_black:
            raw = games_by_black[sol_key]
            if isinstance(raw, list):
                raw = raw[0]
            item = parse_single_wp(raw)
            if item:
                entries.append(item)
                current_id += 1

    for key, label in [("solution Example 1", "Example 1 (Intro)"), ("solution Example 2", "Example 2 (Intro)")]:
        if key in games_by_black:
            raw = games_by_black[key]
            if isinstance(raw, list):
                raw = raw[0]
            item = parse_single_wp(raw, label)
            if item:
                entries.append(item)
                current_id += 1

    if "note ex 325" in games_by_black:
        notes = games_by_black["note ex 325"]
        notes_list = notes if isinstance(notes, list) else [notes]
        for idx_n, label in enumerate(["Bonus: Ex 325 Variation", "Bonus: English Line"]):
            if idx_n < len(notes_list):
                item = parse_single_wp(notes_list[idx_n], label)
                if item:
                    entries.append(item)
                    current_id += 1

    return entries


def parse_generic_pgn(pgn_file, book_category):
    with open(pgn_file, "r", encoding="utf-8", errors="ignore") as f:
        text = f.read()

    chunks = split_pgn_chunks(text)
    entries = []
    current_id = 1

    for chunk in chunks:
        fixed, leading_intro = normalize_chunk(chunk)
        try:
            game = chess.pgn.read_game(io.StringIO(fixed))
        except Exception:
            continue
        if game is None:
            continue

        fen = game.headers.get("FEN", STARTING_FEN)
        try:
            board = chess.Board(fen)
        except Exception:
            continue
        if not board.is_valid():
            board.castling_rights = board.clean_castling_rights()
            if board.is_valid():
                fen = board.fen()

        white = game.headers.get("White", "?").strip()
        black = game.headers.get("Black", "?").strip()
        event = game.headers.get("Event", "?").strip()
        annotator = game.headers.get("Annotator", "").strip()
        eco = game.headers.get("ECO", "").strip()
        result = game.headers.get("Result", "").strip()

        if event and event not in ("?", ""):
            if re.match(r"^[\d/.\-]+$", event):
                title = f"{white} – {black}" if white != "?" and black != "?" else event
            elif white not in ("?", "Unknown", "") and black not in ("?", "Unknown", ""):
                title = f"{event}: {white} – {black}"
            else:
                title = event
        else:
            if white not in ("?", "") and black not in ("?", ""):
                title = f"{white} – {black}"
            else:
                title = white if white not in ("?", "") else (black if black not in ("?", "") else f"Entry {current_id}")

        # Root comment (including leading null-move '1. -- {essay}' intro chapters)
        root_comm = get_node_comment(game)
        intro_text, root_arrows, root_squares = clean_comment(root_comm)
        if game.variations and not game.variations[0].move:
            null_comm, null_arrows, null_sq = clean_comment(get_node_comment(game.variations[0]))
            if null_comm:
                intro_text = f"{intro_text} {null_comm}".strip() if intro_text else null_comm
            root_arrows.extend(null_arrows)
            root_squares.extend(null_sq)
        if leading_intro:
            intro_text = f"{leading_intro} {intro_text}".strip() if intro_text else leading_intro

        tree = serialize_tree(game, board)
        solution = [n["u"] for n in tree]

        if len(solution) > 0:
            is_start = fen.startswith(STARTING_FEN_PREFIX)
            if book_category == "repertoire":
                entry_type = "repertoire"
            elif book_category == "endgames":
                entry_type = "endgame"
            elif is_start:
                entry_type = "game"
            else:
                entry_type = "puzzle"
        else:
            # Keep intro chapters or position studies cleanly
            entry_type = "position"

        entry = {
            "id": current_id,
            "fen": fen,
            "solution": solution,
            "category": title,
            "annotator": annotator if annotator != "?" else "",
            "type": entry_type,
        }
        if eco and eco != "?":
            entry["eco"] = eco
        if result and result not in ("*", "?"):
            entry["result"] = result
        if intro_text:
            entry["intro"] = intro_text
        if root_arrows:
            entry["rootArrows"] = root_arrows
        if root_squares:
            entry["rootSquares"] = root_squares
        if tree and tree_has_metadata(tree):
            entry["tree"] = tree

        entries.append(entry)
        current_id += 1

    return entries


def gather_unique_pgns():
    sources = sorted(
        glob.glob(os.path.join(REPO_DIR, "*.[pP][gG][nN]"))
        + glob.glob(os.path.join(CHESS_BOOKS_DIR, "*.[pP][gG][nN]"))
    )
    by_hash = {}
    for p in sources:
        with open(p, "rb") as f:
            h = hashlib.md5(f.read()).hexdigest()
        if h not in by_hash:
            by_hash[h] = p
        else:
            cur = by_hash[h]
            cur_base = os.path.basename(cur)
            cand_base = os.path.basename(p)
            # Keep original repo keys intact when identical
            if os.path.dirname(p) == REPO_DIR:
                by_hash[h] = p
            elif os.path.dirname(cur) != REPO_DIR:
                if ("(" in cur_base and "(" not in cand_base) or (
                    (cur_base.startswith("GM_") or cur_base.startswith("IM_"))
                    and not (cand_base.startswith("GM_") or cand_base.startswith("IM_"))
                ):
                    by_hash[h] = p
    return sorted(by_hash.values(), key=lambda x: (0 if "woodpecker" in os.path.basename(x).lower() else 1, os.path.basename(x).lower()))


def main():
    pgn_files = gather_unique_pgns()
    if not os.path.isdir(CHESS_BOOKS_DIR) or not os.listdir(CHESS_BOOKS_DIR):
        raise RuntimeError(f"Source directory unavailable: {CHESS_BOOKS_DIR}")

    # Clean stale data files before rebuilding
    for old_js in glob.glob(os.path.join(DATA_DIR, "*.js")):
        os.remove(old_js)

    print(f"Found {len(pgn_files)} unique PGN files.")

    books_list = []
    total_entries = 0
    total_moves = 0

    for pgn_path in pgn_files:
        book_key = os.path.splitext(os.path.basename(pgn_path))[0]
        book_name, author, category = clean_display_name(book_key)

        if "Woodpecker Method 2" in book_key:
            entries = parse_woodpecker_2(pgn_path)
        else:
            entries = parse_generic_pgn(pgn_path, category)

        with_moves = sum(1 for e in entries if len(e["solution"]) > 0)
        positions_only = len(entries) - with_moves
        has_comments = any("intro" in e or tree_has_comments(e.get("tree")) for e in entries)
        has_variations = any("tree" in e and any("v" in n for n in e["tree"]) for e in entries)

        # Fallback author from most frequent annotator tag
        if not author:
            annotators = [e["annotator"] for e in entries if e.get("annotator")]
            if annotators:
                author = max(set(annotators), key=annotators.count)

        # Dominant entry mode
        types_count = {}
        for e in entries:
            types_count[e["type"]] = types_count.get(e["type"], 0) + 1
        default_mode = max(types_count, key=types_count.get) if types_count else "puzzle"

        js_path = os.path.join(DATA_DIR, f"{book_key}.js")
        with open(js_path, "w", encoding="utf-8") as out:
            out.write("window.CHESS_BOOKS = window.CHESS_BOOKS || {};\n")
            out.write(f"window.CHESS_BOOKS[{json.dumps(book_key)}] = ")
            json.dump(entries, out, separators=(",", ":"), ensure_ascii=False)
            out.write(";\n")

        size_kb = max(1, round(os.path.getsize(js_path) / 1024))
        total_entries += len(entries)
        total_moves += sum(len(e["solution"]) for e in entries)

        books_list.append({
            "key": book_key,
            "name": book_name,
            "author": author,
            "category": category,
            "count": len(entries),
            "withMoves": with_moves,
            "positionsOnly": positions_only,
            "defaultMode": default_mode,
            "hasComments": has_comments,
            "hasVariations": has_variations,
            "sizeKb": size_kb,
        })
        print(f"  [{category:10s}] {book_name[:52]:52s} | {len(entries):4d} entries ({with_moves:4d} w/moves) | {size_kb:4d} KB")

    books_list_path = os.path.join(DATA_DIR, "books_list.js")
    with open(books_list_path, "w", encoding="utf-8") as out:
        out.write("window.CHESS_BOOKS_LIST = ")
        json.dump(books_list, out, separators=(",", ":"), ensure_ascii=False)
        out.write(";\n")

    print(f"\nCompiled {len(books_list)} books, {total_entries:,} total entries, {total_moves:,} verified moves!")


if __name__ == "__main__":
    main()
