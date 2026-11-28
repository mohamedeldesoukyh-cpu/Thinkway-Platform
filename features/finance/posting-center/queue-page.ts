type SourcePage<T> = { rows: T[]; count: number };

// The queue RPC derives its count from a window on returned rows. An exhausted
// source therefore reports zero, even when its earlier pages contain documents.
// Recover that source's count without adding its first-page rows a second time.
export async function loadMediaQueuePage<T>(
  types: string[], page: number,
  read: (type: string, offset: number) => Promise<SourcePage<T>>,
) {
  const sources = await Promise.all(types.map(async type => {
    const result = await read(type, page * 50);
    if (page > 0 && result.count === 0 && result.rows.length === 0) {
      const first = await read(type, 0);
      return { ...result, count: first.count };
    }
    return result;
  }));
  return {
    rows: sources.flatMap(source => source.rows),
    count: sources.reduce((total, source) => total + source.count, 0),
    more: sources.some(source => source.count > (page + 1) * 50),
  };
}
