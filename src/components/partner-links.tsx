"use client";
import type { MouseEvent } from "react";
import Image from "next/image";
import { partnerLinks, type PartnerLink } from "@/features/partners/links";
// Engel & Völkers blocks loading inside another page, so each site opens in a
// smaller browser window. Touch browsers open the link as a normal tab.
function openWindow(e: MouseEvent<HTMLAnchorElement>) {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  e.preventDefault();
  const width = Math.min(1100, Math.round(screen.availWidth * 0.75)),
    height = Math.min(800, Math.round(screen.availHeight * 0.8)),
    left = Math.round(window.screenX + (window.outerWidth - width) / 2),
    top = Math.round(window.screenY + (window.outerHeight - height) / 2);
  window.open(
    e.currentTarget.href,
    "_blank",
    `popup,noopener,noreferrer,width=${width},height=${height},left=${left},top=${top}`,
  );
}
export function PartnerLinks({
  title,
  categories,
}: {
  title: string;
  categories: PartnerLink["category"][];
}) {
  const links = partnerLinks.filter((l) => categories.includes(l.category));
  if (!links.length) return null;
  return (
    <section className="partner-links" aria-label={title}>
      <h2>{title}</h2>
      <div className="partner-grid">
        {links.map((l) => (
          <a
            key={l.url}
            className="partner-card"
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={openWindow}
          >
            <Image src={l.image} alt="" width={640} height={427} />
            <strong>{l.title}</strong>
            <span>{l.site}</span>
            <b>Search live listings ↗</b>
          </a>
        ))}
      </div>
      <p className="fine">
        Searches open on the company&apos;s own site in a separate window or
        tab. Netcozy stays open here. Photos are illustrative, and Netcozy does
        not verify outside listings.
      </p>
    </section>
  );
}
