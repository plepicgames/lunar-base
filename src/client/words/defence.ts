// The words of a defence that both tables show (architecture, Decisions, D12).

import type { GameView } from "../../protocol/messages.ts";
import { cardName } from "../cards.ts";

type Asked = Extract<NonNullable<GameView["pending"]>, { options: unknown }>;

export const DEFENCE_NOTE = "You may defend with an Influence from your hand.";

/** Who played what, for a defence: null for another kind, or when the view does not say it. */
export function defenceTitle(view: GameView, asked: Asked): string | null {
  const agent = view.play.at(-1);
  if (asked.kind !== "defence" || agent === undefined) return null;
  const actor = asked.options.find((option) => typeof option.actor === "number")?.actor;
  const player = view.players.find(({ seat }) => seat === actor);
  if (player === undefined) return null;
  return `${player.seat === view.you ? "You" : player.name} played ${cardName(agent.cardId)}`;
}

/** The options of a defence with "Do not defend" last, the others in the engine's order. */
export function declineLast(options: Asked["options"]): Asked["options"] {
  const last = ({ id }: Asked["options"][number]) => (id === "decline" ? 1 : 0);
  return [...options].sort((one, other) => last(one) - last(other));
}
