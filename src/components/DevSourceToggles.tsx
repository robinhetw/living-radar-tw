import { SOURCES, type SourceId } from '../engine/types';

// 條件式動態載入，正式建置才不會包含這份樣式。
if (import.meta.env.DEV) void import('./DevSourceToggles.css');

type Props = { failedSources: SourceId[]; onChange: (failed: SourceId[]) => void };

/** 只在開發模式使用（import.meta.env.DEV），模擬個別來源載入失敗。 */
export default function DevSourceToggles({ failedSources, onChange }: Props) {
  return (
    <fieldset className="card dev-sources">
      <legend>開發工具：模擬來源失敗</legend>
      {SOURCES.map((source) => (
        <label key={source}>
          <input
            type="checkbox"
            checked={failedSources.includes(source)}
            onChange={(event) =>
              onChange(
                event.target.checked
                  ? [...failedSources, source]
                  : failedSources.filter((s) => s !== source),
              )
            }
          />
          {source}
        </label>
      ))}
    </fieldset>
  );
}
