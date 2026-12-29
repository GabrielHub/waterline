export interface PrintTableProps {
  heads: readonly string[];
  /** The name first. */
  rows: readonly (readonly string[])[];
}

/** A long list on paper: a line for each, without pictures. */
export const PrintTable = ({ heads, rows }: PrintTableProps) => (
  <table className="mt-6 w-full text-left text-[8.5pt] leading-snug">
    <thead>
      <tr>
        {heads.map((head) => (
          <th key={head} scope="col" className="border-b pr-4 pb-1 font-semibold">
            {head}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {rows.map(([name, ...cells], i) => (
        // A name can be there twice, and paper does not change.
        <tr key={`${i} ${name}`} className="break-inside-avoid align-top">
          <th scope="row" className="py-0.5 pr-4 font-normal">
            {name}
          </th>
          {cells.map((cell, k) => (
            <td key={heads[k + 1]} className="py-0.5 pr-4">
              {cell}
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  </table>
);
