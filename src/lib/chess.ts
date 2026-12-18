import { Chess } from "chess.js";
import type { Key } from "chessground/types";
import type { BoardColor, MoveView, PuzzlePlan } from "../types";

const PIECE_VALUES: Record<string, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export function colorFromTurn(turn: "w" | "b"): BoardColor {
  return turn === "w" ? "white" : "black";
}

export function oppositeColor(color: BoardColor): BoardColor {
  return color === "white" ? "black" : "white";
}

export function turnFromColor(color: BoardColor): "w" | "b" {
  return color === "white" ? "w" : "b";
}

function moveNumberFromFen(fen: string): number {
  const value = Number(fen.split(" ")[5]);
  return Number.isFinite(value) && value > 0 ? value : 1;
}

/**
 * Replays a Lichess puzzle line with chess.js and records SAN, move numbers,
 * and which plies belong to the solver. The first ply is always the opponent's
 * forced move; every odd-indexed ply is the solver's move.
 */
export function analyzePuzzle(fen: string, moves: string[]): PuzzlePlan {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    throw new Error(`Invalid FEN: ${fen}`);
  }

  const firstTurn = chess.turn();
  const playerTurn = firstTurn === "w" ? "b" : "w";
  const playerColor = colorFromTurn(playerTurn);
  const opponentColor = oppositeColor(playerColor);

  const views: MoveView[] = moves.map((uci, index) => {
    const color = colorFromTurn(chess.turn());
    const moveNumber = moveNumberFromFen(chess.fen());
    const label = color === "white" ? `${moveNumber}.` : `${moveNumber}...`;

    let move;
    try {
      move = chess.move(uci);
    } catch {
      throw new Error(`Illegal solution move "${uci}" at ply ${index + 1}`);
    }

    return {
      index,
      uci,
      san: move.san,
      from: move.from as Key,
      to: move.to as Key,
      promotion: move.promotion,
      color,
      moveNumber,
      label,
      byPlayer: index % 2 === 1,
      isCheck: chess.inCheck(),
      isMate: chess.isCheckmate(),
    };
  });

  if (views.length < 2 || views.length % 2 !== 0) {
    throw new Error("A puzzle line must contain at least two plies and end on the solver's move.");
  }

  const firstMove = views[0];
  const opener = new Chess(fen);
  opener.move(firstMove.uci);

  return {
    playerColor,
    opponentColor,
    playerTurn,
    startFen: opener.fen(),
    startLastMove: [firstMove.from, firstMove.to],
    moves: views,
  };
}

/** Legal destination squares keyed by origin square, ready for chessground. */
export function getDests(fen: string): Map<Key, Key[]> {
  const dests = new Map<Key, Key[]>();
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return dests;
  }

  for (const move of chess.moves({ verbose: true })) {
    const from = move.from as Key;
    const to = move.to as Key;
    const existing = dests.get(from);
    if (!existing) {
      dests.set(from, [to]);
    } else if (!existing.includes(to)) {
      existing.push(to);
    }
  }
  return dests;
}

/** Cheap FEN parse check (no move generation) for dataset filtering. */
export function isValidFen(fen: string): boolean {
  try {
    new Chess(fen);
    return true;
  } catch {
    return false;
  }
}

export function isKingInCheck(fen: string): boolean {
  try {
    return new Chess(fen).inCheck();
  } catch {
    return false;
  }
}

export function isPromotionMove(fen: string, from: Key, to: Key): boolean {
  try {
    const chess = new Chess(fen);
    return chess
      .moves({ verbose: true })
      .some((move) => move.from === from && move.to === to && Boolean(move.promotion));
  } catch {
    return false;
  }
}

/** Positive numbers favor White, negative numbers favor Black. */
export function getMaterialBalance(fen: string): number {
  const placement = fen.split(" ")[0] ?? "";
  let balance = 0;
  for (const char of placement) {
    const value = PIECE_VALUES[char.toLowerCase()] ?? 0;
    if (char === char.toUpperCase()) {
      balance += value;
    } else {
      balance -= value;
    }
  }
  return balance;
}
