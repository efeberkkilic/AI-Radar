import { modelNameParts } from '../../utils/modelName';

export const BenchmarkModelName = ({ name }: { name: string }) => {
  const parts = modelNameParts(name);
  return <span className="block min-w-0 text-left" title={name}>
    <span className="block break-words text-xs font-medium leading-relaxed text-foreground [overflow-wrap:anywhere]">{parts.name}</span>
    {parts.variant && <span className="mt-0.5 block break-words text-[10px] leading-relaxed text-subtle [overflow-wrap:anywhere]">{parts.variant}</span>}
  </span>;
};
