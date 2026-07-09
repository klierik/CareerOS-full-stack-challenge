import type { Meta, StoryObj } from "@storybook/react-vite";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "./card";
import { Input } from "./input";
import { Button } from "./button";

const meta = {
  title: "UI/Card",
  component: Card,
  parameters: { layout: "centered" },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="w-96">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Card>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Basic: Story = {
  render: () => (
    <Card>
      <CardHeader>
        <CardTitle>Shorten a URL</CardTitle>
        <CardDescription>Only http and https links are supported.</CardDescription>
      </CardHeader>
      <CardContent className="flex gap-2">
        <Input placeholder="https://example.com" className="flex-1" />
        <Button>Shorten</Button>
      </CardContent>
    </Card>
  ),
};
