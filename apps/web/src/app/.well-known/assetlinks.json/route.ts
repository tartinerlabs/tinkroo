/**
 * Lets the Android app open tinkroo.com links. Which pages it opens is set in
 * apps/mobile/app.config.js.
 *
 * The fingerprints are Google Play's app signing keys for this app, from Play
 * Console. Android versions use different ones, so all of them are listed.
 * TODO(before release): add com.tinkroo.mobile with its own fingerprints when
 * Android moves to it (see apps/mobile/.eas/workflows/deploy.yml).
 */
export function GET() {
  return Response.json([
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: "com.tinkroo.mobile.preview",
        sha256_cert_fingerprints: [
          "5C:74:CA:1B:2A:F8:43:EA:D0:25:6A:68:83:64:D9:82:2E:EE:33:BE:5C:D6:18:F1:2D:D5:D8:D6:15:22:E3:30",
          "2F:58:09:25:87:CB:10:E4:98:A2:E3:31:04:FF:09:4A:FF:79:28:20:FB:0A:B3:61:36:8A:8E:37:73:5D:37:A7",
          "55:C8:FF:B2:65:CB:41:17:07:05:7C:AF:96:CC:06:FE:B3:8C:0B:9A:C0:AD:57:C7:4F:A1:0D:11:79:AA:57:C7",
        ],
      },
    },
  ]);
}
