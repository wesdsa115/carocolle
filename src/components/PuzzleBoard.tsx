import { useEffect, useRef } from "react";
import { Chessground } from "chessground";
import type { Api } from "chessground/api";
import type { Key } from "chessground/types";
import type {
  BoardColor,
  BoardTheme,
  HintShape,
  PieceSetId,
  PromotionPiece,
  PromotionRequest,
} from "../types";

const PIECE_SET_LINK_ID = "carocolle-piece-set-css";

interface PuzzleBoardProps {
  fen: string;
  orientation: BoardColor;
  turnColor: BoardColor;
  check: boolean;
  lastMove: [Key, Key] | null;
  movableColor?: BoardColor;
  dests: Map<Key, Key[]>;
  hint: HintShape | null;
  resetNonce: number;
  theme: BoardTheme;
  pieceSet: PieceSetId;
  mistake: boolean;
  promotion: PromotionRequest | null;
  onMove: (orig: Key, dest: Key) => void;
  onPromote: (piece: PromotionPiece) => void;
  onCancelPromotion: () => void;
}

const PROMOTION_CHOICES: ReadonlyArray<{
  piece: PromotionPiece;
  label: string;
  white: string;
  black: string;
}> = [
  { piece: "q", label: "Queen", white: "♕", black: "♛" },
  { piece: "r", label: "Rook", white: "♖", black: "♜" },
  { piece: "b", label: "Bishop", white: "♗", black: "♝" },
  { piece: "n", label: "Knight", white: "♘", black: "♞" },
];

export function PuzzleBoard({
  fen,
  orientation,
  turnColor,
  check,
  lastMove,
  movableColor,
  dests,
  hint,
  resetNonce,
  theme,
  pieceSet,
  mistake,
  promotion,
  onMove,
  onPromote,
  onCancelPromotion,
}: PuzzleBoardProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<Api | null>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  // Create the chessground instance once; subsequent props sync through api.set.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const api = Chessground(host, {
      fen,
      orientation,
      turnColor,
      check,
      lastMove: lastMove ?? undefined,
      coordinates: false,
      animation: { enabled: true, duration: 190 },
      movable: {
        free: false,
        color: movableColor,
        dests,
        showDests: true,
        rookCastle: true,
        events: {
          after: (orig, dest) => onMoveRef.current(orig, dest),
        },
      },
      draggable: { enabled: true, showGhost: true },
      selectable: { enabled: true },
      premovable: { enabled: false },
      predroppable: { enabled: false },
      drawable: { enabled: false, visible: true },
      highlight: { lastMove: true, check: true },
      disableContextMenu: true,
    });

    apiRef.current = api;
    return () => {
      api.destroy();
      apiRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the board in sync with the trainer state, including forced resets.
  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;

    api.set({
      fen,
      orientation,
      turnColor,
      check,
      lastMove: lastMove ?? undefined,
      movable: {
        free: false,
        color: movableColor,
        dests,
        showDests: true,
        rookCastle: true,
      },
    });
  }, [fen, orientation, turnColor, check, lastMove, movableColor, dests, resetNonce]);

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    if (!hint) {
      api.setAutoShapes([]);
      return;
    }
    if (hint.dest) {
      api.setAutoShapes([{ orig: hint.orig, dest: hint.dest, brush: "green" }]);
    } else {
      api.setAutoShapes([{ orig: hint.orig, brush: "green" }]);
    }
  }, [hint]);

  const files =
    orientation === "white"
      ? ["a", "b", "c", "d", "e", "f", "g", "h"]
      : ["h", "g", "f", "e", "d", "c", "b", "a"];
  const ranks =
    orientation === "white"
      ? ["8", "7", "6", "5", "4", "3", "2", "1"]
      : ["1", "2", "3", "4", "5", "6", "7", "8"];
  const bottomRank = orientation === "white" ? 1 : 8;
  const leftFileIndex = orientation === "white" ? 0 : 7;

  const squareIsDark = (fileIndex: number, rank: number): boolean =>
    (fileIndex + (rank - 1)) % 2 === 0;

  // Non-default piece sets ship as small public CSS files, loaded on demand.
  // Their rules are scoped under `.piece-set-<id>`, so Cburnett (bundled)
  // remains the fallback whenever no extra stylesheet is present.
  useEffect(() => {
    const existing = document.getElementById(PIECE_SET_LINK_ID) as HTMLLinkElement | null;
    if (pieceSet === "cburnett") {
      existing?.remove();
      return;
    }
    const link = existing ?? document.createElement("link");
    link.id = PIECE_SET_LINK_ID;
    link.rel = "stylesheet";
    const href = `${import.meta.env.BASE_URL}pieces/${pieceSet}.css`;
    if (link.getAttribute("href") !== href) {
      link.setAttribute("href", href);
    }
    if (!link.parentNode) {
      document.head.appendChild(link);
    }
  }, [pieceSet]);

  return (
    <div
      className={`board-frame board-theme-${theme} piece-set-${pieceSet}${
        mistake ? " is-mistake" : ""
      }${promotion ? " is-promoting" : ""}`}
    >
      <div
        ref={hostRef}
        className="cg-host"
        role="application"
        aria-label="Chess puzzle board"
      />

      <div className="board-coords" aria-hidden="true">
        <div className="coord-files">
          {files.map((file) => {
            const fileIndex = file.charCodeAt(0) - 97;
            const dark = squareIsDark(fileIndex, bottomRank);
            return (
              <span key={file} className={dark ? "is-dark" : "is-light"}>
                {file}
              </span>
            );
          })}
        </div>
        <div className="coord-ranks">
          {ranks.map((rank) => {
            const dark = squareIsDark(leftFileIndex, Number(rank));
            return (
              <span key={rank} className={dark ? "is-dark" : "is-light"}>
                {rank}
              </span>
            );
          })}
        </div>
      </div>

      {promotion && (
        <div className="promotion-backdrop" role="presentation">
          <div
            className="promotion-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Choose a promotion piece"
          >
            <div className="promotion-heading">
              <span className="eyebrow">Pawn promotion</span>
              <p>Choose your piece</p>
            </div>
            <div className="promotion-options">
              {PROMOTION_CHOICES.map((choice) => (
                <button
                  key={choice.piece}
                  type="button"
                  className={`promotion-option ${promotion.color}`}
                  onClick={() => onPromote(choice.piece)}
                  aria-label={`Promote to ${choice.label}`}
                  title={`Promote to ${choice.label}`}
                >
                  <span className="promotion-glyph">
                    {promotion.color === "white" ? choice.white : choice.black}
                  </span>
                  <span className="promotion-label">{choice.label}</span>
                </button>
              ))}
            </div>
            <button type="button" className="promotion-cancel" onClick={onCancelPromotion}>
              Cancel move
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
