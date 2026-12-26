import { expect, test } from "vitest";
import { distanceKm } from "./geocode";

const at = (latitude: number, longitude: number) => ({ latitude, longitude });

test("distances are along the ground, to one decimal place", () => {
  expect(distanceKm(at(1.3, 103.8), at(1.3, 103.8))).toBe(0);
  // One degree of a circle of radius 6371 km is 111.19 km
  expect(distanceKm(at(1, 103.8), at(2, 103.8))).toBe(111.2);
  // A tenth of a degree along the equator, and half that at 60° north
  expect(distanceKm(at(0, 103.8), at(0, 103.9))).toBe(11.1);
  expect(distanceKm(at(60, 103.8), at(60, 103.9))).toBe(5.6);
});
