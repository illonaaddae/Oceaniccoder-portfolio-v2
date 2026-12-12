export type Mood = "idle" | "worried" | "relieved" | "bye";

const SAYS: Record<Mood, string> = {
  idle: "",
  worried: "Was it something I fixed?",
  relieved: "Back to work!",
  bye: "Bye for now",
};

/**
 * Style B for the cancel moment (preview): a small 3D maintenance bot, drawn
 * in CSS from the site's tokens, beside the slip. It floats while the plan is
 * open, droops when Cancel is opened, jumps when the plan is kept and waves
 * when it ends. Decoration only: the words that matter are in the panel.
 */
export default function PlanBuddy({ mood, where }: { mood: Mood; where: "side" | "inline" }) {
  return (
    <div className="pl-buddy" data-mood={mood} data-where={where} aria-hidden="true">
      <p className="pl-buddy-says" key={mood}>
        {SAYS[mood]}
      </p>
      <div className="pl-bot">
        <span className="pl-bot-antenna" />
        <span className="pl-bot-head">
          <span className="pl-bot-face">
            <span className="pl-bot-eye" />
            <span className="pl-bot-eye" />
            <span className="pl-bot-mouth" />
          </span>
        </span>
        <span className="pl-bot-body">
          <span className="pl-bot-arm pl-bot-arm-l" />
          <span className="pl-bot-arm pl-bot-arm-r" />
          <span className="pl-bot-badge">oc</span>
        </span>
        <span className="pl-bot-shadow" />
      </div>
    </div>
  );
}
