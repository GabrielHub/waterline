import type { Plant, Species } from "../data/schema";

type Method = NonNullable<Species["breedingMethod"]>;
type Underwater = NonNullable<Plant["underwater"]>;

/** What the pages about animals and plants say beside src/copy/library.ts: breeding, shops, and house plants. */
export const living = {
  animal: {
    /** In the order of `soldAt`. */
    soldAt: {
      chain: "Chain pet shops in the US sell it.",
      specialist: "Aquarium shops in the US sell it.",
      order: "It usually has to be ordered.",
    } satisfies Record<NonNullable<Species["soldAt"]>, string>,
    /** For animals that are small in the shop and large at home. */
    grows: (size: string) => `It grows to ${size} but is usually sold young.`,
    method: {
      livebearer: "It gives birth to live young.",
      "egg-scatterer": "It scatters its eggs and leaves them unguarded.",
      "plant-spawner": "It lays its eggs on or among plants.",
      "substrate-spawner":
        "It lays its eggs on a stone, a leaf or the bottom, and usually guards them.",
      "cave-spawner": "It lays eggs in a cave or another hiding place and guards them.",
      mouthbrooder: "A parent carries the eggs or young in its mouth.",
      "bubble-nester": "It builds a bubble nest for its eggs.",
      annual: "Its eggs have to dry out for a time before they hatch.",
      "egg-carrier": "A parent carries the eggs on its body until they hatch.",
      "egg-layer": "It lays eggs.",
      varies: "We found no clear account of how it breeds.",
    } satisfies Record<Method, string>,
  },

  animals: {
    sold: {
      label: "Sold in chain pet shops",
      words: "sold in chain pet shops",
      note: "US pet shop chains listed these animals in January 2027. Your local shop may not have them.",
    },
    easyToBreed: { label: "Easy to breed", words: "easy to breed" },
    method: {
      label: "How it breeds",
      options: {
        livebearer: "Gives birth to live young",
        "egg-scatterer": "Scatters eggs",
        "plant-spawner": "Lays eggs on plants",
        "substrate-spawner": "Lays on stones, leaves or the bottom",
        "cave-spawner": "Lays eggs in caves",
        mouthbrooder: "Carries young in its mouth",
        "bubble-nester": "Builds a bubble nest",
        annual: "Eggs need a dry period",
        "egg-carrier": "Carries eggs on its body",
        "egg-layer": "Lays eggs in other ways",
        varies: "Breeding method unclear",
      } satisfies Record<Method, string>,
      now: {
        livebearer: "giving birth to live young",
        "egg-scatterer": "scattering eggs",
        "plant-spawner": "laying eggs on or among plants",
        "substrate-spawner": "laying eggs on stones, leaves or the tank bottom",
        "cave-spawner": "laying eggs in caves",
        mouthbrooder: "carrying eggs or young in their mouths",
        "bubble-nester": "building bubble nests",
        annual: "with eggs that need a dry period",
        "egg-carrier": "carrying eggs on their bodies",
        "egg-layer": "laying eggs in other ways",
        varies: "with no clear record of how they breed",
      } satisfies Record<Method, string>,
    },
  },

  housePlant: {
    answer: {
      no: "No. This house plant won’t survive under water.",
      "roots-only": "Keep only the roots in water. This house plant’s leaves die under water.",
    } satisfies Record<Underwater, string>,
    detail: {
      no: "Shops sell it alongside water plants. It can look healthy for a while before it rots and pollutes the water.",
      "roots-only":
        "Shops sell it alongside water plants. Under water, it can look healthy for a while before it rots.",
    } satisfies Record<Underwater, string>,
    planted: (what: string) => `Your plan includes ${what}.`,
    openStock: "Take it out on Stock",
    mark: {
      no: "Dies under water",
      "roots-only": "Only its roots in water",
    } satisfies Record<Underwater, string>,
    kind: "House plant",
    instead: "Similar water plants",
    insteadNote: "These plants can grow with their leaves under water.",
    underwater: "What happens under water",
    growing: "As a house plant",
    rootsWater: "Water for its roots",
    more: "Browse house plants sold for tanks",
  },

  housePlants: {
    filter: "House plants sold for tanks",
    words: "only house plants sold for tanks",
    pictures: "House plants have no picture.",
  },
} as const;
