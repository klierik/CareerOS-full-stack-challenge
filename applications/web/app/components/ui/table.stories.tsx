import type { Meta, StoryObj } from "@storybook/react-vite";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "./table";
import { Badge } from "./badge";

const meta = {
  title: "UI/Table",
  component: Table,
  parameters: { layout: "centered" },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="w-[36rem]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Table>;

export default meta;
type Story = StoryObj<typeof meta>;

const rows = [
  { code: "Z1y6fB0", url: "https://example.com/a", clicks: 12 },
  { code: "aB3kQ9x", url: "https://careeros.com/jobs", clicks: 128 },
];

export const UrlStats: Story = {
  render: () => (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Short</TableHead>
          <TableHead>Original</TableHead>
          <TableHead className="text-right">Clicks</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.code}>
            <TableCell className="font-mono">/s/{r.code}</TableCell>
            <TableCell className="text-muted-foreground">{r.url}</TableCell>
            <TableCell className="text-right">
              <Badge>{r.clicks}</Badge>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  ),
};
