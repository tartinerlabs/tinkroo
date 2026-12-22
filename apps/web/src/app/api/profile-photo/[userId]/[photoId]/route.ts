import { getProfilePhoto } from "@web/lib/data/settings/account";

export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/profile-photo/[userId]/[photoId]">,
) {
  const { userId, photoId } = await params;
  const photo = await getProfilePhoto(userId, photoId);
  if (!photo) return new Response(null, { status: 404 });
  return new Response(photo.stream, {
    headers: {
      "Content-Type": photo.type,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
