import { exportMyData } from "@web/lib/data/settings/privacy";

/** "Download your data" in Settings: the signed-in person's data as a file. */
export async function GET() {
  const data = await exportMyData();
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="tinkroo-my-data.json"',
      "Cache-Control": "private, no-store",
    },
  });
}
