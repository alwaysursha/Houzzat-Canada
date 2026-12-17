import type { PropertyType } from "@prisma/client";

const INTERIORS = [
  "/demo-listings/demo-living-room.jpg",
  "/demo-listings/demo-kitchen.jpg",
  "/demo-listings/demo-dining.jpg",
  "/demo-listings/demo-bedroom.jpg",
  "/demo-listings/demo-bathroom.jpg",
  "/demo-listings/demo-condo-living.jpg",
] as const;

const EXTERIORS: Record<PropertyType, readonly string[]> = {
  DETACHED: [
    "/demo-listings/demo-detached-brick.jpg",
    "/demo-listings/demo-detached-modern.jpg",
    "/demo-listings/demo-bungalow.jpg",
  ],
  SEMI_DETACHED: [
    "/demo-listings/demo-semi.jpg",
    "/demo-listings/demo-detached-brick.jpg",
  ],
  TOWNHOUSE: [
    "/demo-listings/demo-townhouse.jpg",
    "/demo-listings/demo-semi.jpg",
  ],
  CONDO_APT: ["/demo-listings/demo-condo-tower.jpg"],
  CONDO_TOWNHOUSE: [
    "/demo-listings/demo-townhouse.jpg",
    "/demo-listings/demo-condo-tower.jpg",
  ],
  MULTIPLEX: [
    "/demo-listings/demo-semi.jpg",
    "/demo-listings/demo-townhouse.jpg",
  ],
  VACANT_LAND: ["/demo-listings/demo-bungalow.jpg"],
  OFFICE: ["/demo-listings/demo-office.jpg"],
  RETAIL: ["/demo-listings/demo-storefront.jpg"],
  INDUSTRIAL: ["/demo-listings/demo-office.jpg", "/demo-listings/demo-storefront.jpg"],
  MIXED_USE: [
    "/demo-listings/demo-storefront.jpg",
    "/demo-listings/demo-condo-tower.jpg",
  ],
  OTHER: ["/demo-listings/demo-office.jpg"],
};

/** Five distinct synthetic photos. The first image is the property exterior. */
export function demoPhotoSet(propertyType: PropertyType, index: number): string[] {
  const exteriors = EXTERIORS[propertyType];
  const ordered = [
    exteriors[index % exteriors.length]!,
    ...INTERIORS.map((_, offset) => INTERIORS[(index + offset) % INTERIORS.length]!),
  ];
  const unique: string[] = [];
  for (const url of ordered) {
    if (!unique.includes(url)) unique.push(url);
    if (unique.length === 5) break;
  }
  return unique;
}
