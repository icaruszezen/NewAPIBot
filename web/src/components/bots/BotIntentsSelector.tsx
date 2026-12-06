import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DEFAULT_INTENTS_VALUE,
  hasIntentBit,
  QQ_INTENT_CATALOG,
  toggleIntentBit,
} from "@/lib/qqIntents";

interface BotIntentsSelectorProps {
  value: number;
  onChange: (nextValue: number) => void;
}

export function BotIntentsSelector({ value, onChange }: BotIntentsSelectorProps) {
  const applyPreset = (mask: number) => onChange(mask >>> 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => applyPreset(DEFAULT_INTENTS_VALUE)}
          >
            推荐默认（群聊/单聊 + 频道 @消息）
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => applyPreset(1 << 25)}
          >
            仅 QQ 群与单聊
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => applyPreset((1 << 0) | (1 << 1) | (1 << 30))}
          >
            频道公域基础三项
          </Button>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
          <span>Intents Bitmask:</span>
          <Badge variant="secondary" className="font-mono tabular-nums">
            {value >>> 0} (0x{(value >>> 0).toString(16).toUpperCase()})
          </Badge>
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {QQ_INTENT_CATALOG.map((intent) => {
          const checked = hasIntentBit(value, intent.bit);
          return (
            <label
              key={intent.key}
              className="flex cursor-pointer items-start gap-3 rounded-lg border bg-card p-3 transition-colors hover:bg-accent/40 has-[[data-state=checked]]:border-foreground/30 has-[[data-state=checked]]:bg-accent/30"
            >
              <Checkbox
                checked={checked}
                onCheckedChange={(c) => onChange(toggleIntentBit(value, intent.bit, c === true))}
                className="mt-0.5"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-medium leading-tight">{intent.name}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    1&lt;&lt;{intent.bit}
                  </span>
                  {intent.requiresApproval ? (
                    <Badge variant="warning" className="text-[10px] px-1.5 py-0">
                      需申请权限
                    </Badge>
                  ) : (
                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                      常用/基础
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {intent.description}
                </p>
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {intent.events.slice(0, 3).map((evt) => (
                    <span
                      key={evt}
                      className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
                    >
                      {evt}
                    </span>
                  ))}
                  {intent.events.length > 3 && (
                    <span className="text-[10px] text-muted-foreground">
                      +{intent.events.length - 3}
                    </span>
                  )}
                </div>
              </div>
            </label>
          );
        })}
      </div>
    </div>
  );
}
