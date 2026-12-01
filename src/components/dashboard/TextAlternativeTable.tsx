import type { TableData } from './chartData';

interface TextAlternativeTableProps {
  data: TableData;
}

/** Table alternative listing the same values as its chart (Req 6.5, 12.6). */
export function TextAlternativeTable({ data }: TextAlternativeTableProps) {
  return (
    <details className="chart-details">
      <summary className="chart-summary">View as table</summary>
      <div className="chart-table-wrap" tabIndex={0} role="region" aria-label={`${data.caption} table`}>
        <table className="chart-table">
          <caption>{data.caption}</caption>
          <thead>
            <tr>
              {data.headers.map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row) => (
              <tr key={row[0]}>
                {row.map((cell, i) =>
                  i === 0 ? (
                    <th key={i} scope="row">
                      {cell}
                    </th>
                  ) : (
                    <td key={i}>{cell}</td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
