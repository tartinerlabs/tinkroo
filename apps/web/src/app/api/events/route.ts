// The live-updates stream is gone, but app builds from before its removal still
// call this every second until they get a 401, which makes them stop.
export function GET() {
  return new Response(null, { status: 401 });
}
