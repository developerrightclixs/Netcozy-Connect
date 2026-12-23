export type PartnerLink = {
  category: "YACHT" | "AVIATION" | "PROPERTY";
  title: string;
  site: string;
  url: string;
  image: string;
};
// Every URL here must be a live search page. Photo sources are public domain:
// rawpixel 8809322 (yacht), 6080438 (aircraft), 5905489 (Paris),
// 3293280 (Los Angeles), 3338734 (Denver); flickr 19286330813 (Dubai).
const property = (title: string, path: string, image: string): PartnerLink => ({
  category: "PROPERTY",
  title,
  site: "Engel & Völkers",
  url: `https://www.engelvoelkers.com/${path}`,
  image,
});
export const partnerLinks: PartnerLink[] = [
  {
    category: "YACHT",
    title: "Yachts & boats",
    site: "Engel & Völkers Yachting",
    url: "https://evyachtsales.com/",
    image: "/partners/yacht.webp",
  },
  {
    category: "AVIATION",
    title: "Aircraft for sale",
    site: "GlobalAir.com",
    url: "https://www.globalair.com/aircraft-for-sale",
    image: "/partners/aircraft.webp",
  },
  property(
    "Paris",
    "fr/en/properties/res/sale/real-estate/ile-de-france/paris",
    "/partners/paris.webp",
  ),
  property(
    "Dubai",
    "ae/en/properties/res/sale/real-estate/dubai/dubai",
    "/partners/dubai.jpg",
  ),
  property(
    "Los Angeles",
    "us/en/properties/res/sale/real-estate/california/los-angeles",
    "/partners/los-angeles.webp",
  ),
  property(
    "Denver",
    "us/en/properties/res/sale/real-estate/colorado/denver",
    "/partners/denver.webp",
  ),
];
