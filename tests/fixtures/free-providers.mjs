const fetchOriginal = globalThis.fetch;
const image = "https://images.pexels.com/photos/42/pexels-photo-42.jpeg";
const photo = {
  id: 42,
  url: "https://www.pexels.com/photo/42/",
  photographer: "Fixture Photographer",
  alt: "Coastal lighthouse",
  src: { medium: image, large: image },
};

globalThis.fetch = async (input, options) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin === "https://api.pexels.com") {
    if (new Headers(options?.headers).get("Authorization") !== "fixture-pexels")
      return new Response(null, { status: 401 });
    if (url.pathname === "/v1/search")
      return Response.json({ photos: [photo] });
    if (url.pathname === "/v1/photos/42") return Response.json(photo);
    if (url.pathname === "/videos/search")
      return Response.json({
        videos: [
          {
            id: 43,
            url: "https://www.pexels.com/video/43/",
            image,
            user: { name: "Fixture Videographer" },
          },
        ],
      });
    return new Response(null, { status: 404 });
  }
  if (url.href === image)
    return new Response(new Uint8Array([255, 216, 255, 217]), {
      headers: { "Content-Type": "image/jpeg" },
    });
  if (
    url.origin === process.env.SUPABASE_URL &&
    url.pathname === "/auth/v1/token" &&
    url.searchParams.get("grant_type") === "pkce"
  ) {
    const { auth_code, code_verifier } = JSON.parse(options.body);
    const { createHash } = await import("node:crypto");
    if (
      auth_code !==
      createHash("sha256").update(code_verifier).digest("base64url")
    )
      return new Response(null, { status: 400 });
    return Response.json({
      access_token: "fixture-access",
      refresh_token: "fixture-refresh",
      user: {
        email: "linkedin@example.test",
        email_confirmed_at: "2026-11-27",
      },
    });
  }
  return fetchOriginal(input, options);
};
