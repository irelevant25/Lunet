import { FixtureChannel } from '../desk/desk-types';
import type { LightsInfo } from '../desk/hub-contract';

/**
 * The lights of the lists that Lunet carries in itself (FixtureLibrary in the desk program), so that
 * lights are added without the internet:
 *
 * - the Open Fixture Library (open-fixture-library.org, MIT license): about 650 lights;
 * - the library of QLC+ (qlcplus.org, Apache 2.0 license): about 1,800 lights;
 * - Jahoda, Lunet's own list: lights neither has, written from their manuals.
 *
 * The desk program gives the page the list of them (GET /api/library), and a light with the channels
 * of each of its modes (GET /api/library/light). Look for newer lists, on the PC, reads the
 * libraries' repositories again. What is chosen goes into the project.
 */

/** The libraries, by the short name the page keeps with every light of theirs. */
export type LibraryName = 'ofl' | 'qlcplus' | 'jahoda';

/** What the page calls each library: short, for the list, and in full. */
export const LIBRARY_NAMES: Readonly<Record<LibraryName, { readonly short: string; readonly full: string }>> = {
  ofl: { short: 'OFL', full: 'the Open Fixture Library' },
  qlcplus: { short: 'QLC+', full: 'the library of QLC+' },
  jahoda: { short: 'Jahoda', full: "Jahoda, Lunet's own list" },
};

// What earlier pages kept the lists of the libraries under, when the browser fetched them: they go.
const EARLIER_CACHE_KEYS = ['lumenet-library-ofl', 'lumenet-library-qlcplus', 'lumenet-fixture-library'];

/** A light of a library, as the list names it. */
export interface LibraryEntry {
  readonly library: LibraryName;
  /** Its file: "american-dj/inno-pocket-spot" in the Open Fixture Library, "qlcplus:American_DJ/American-DJ-Dotz-Bar-1.4.qxf" in QLC+. */
  readonly source: string;
  readonly maker: string;
  /** Its name as the list says it, like "Inno Pocket Spot". */
  readonly model: string;
  /** What kind of light it is, as its library says: "Moving Head"; empty when it does not say. */
  readonly category?: string;
  /** Its modes, each with how many channels it has. */
  readonly modes?: readonly { readonly name: string; readonly channels: number }[];
}

/** A mode of a light of the library, with its channels as the desk keeps them. */
export interface LibraryMode {
  readonly name: string;
  readonly channels: FixtureChannel[];
}

/** A light of a library, with its modes. */
export interface LibraryFixture {
  readonly library: LibraryName;
  readonly source: string;
  readonly maker: string;
  readonly model: string;
  readonly categories: readonly string[];
  readonly modes: LibraryMode[];
}

/** The lights of both libraries, and how the lists stand. */
export interface LibraryIndex {
  readonly entries: LibraryEntry[];
  readonly info: LightsInfo | null;
}

/** Every light of both libraries, by maker and model, as the desk program lists them. */
export async function libraryIndex(fetcher: typeof fetch = fetch): Promise<LibraryIndex> {
  forgetEarlierCaches();
  const answer = await answerOf(fetcher, '/api/library');
  const body = (await answer.json()) as { info?: LightsInfo; lights?: LibraryEntry[] };
  return { entries: body.lights ?? [], info: body.info ?? null };
}

/** The lights of one library. */
export async function libraryList(library: LibraryName, fetcher: typeof fetch = fetch): Promise<LibraryEntry[]> {
  return (await libraryIndex(fetcher)).entries.filter((entry) => entry.library === library);
}

/** A light of the libraries with the channels of each of its modes. */
export async function libraryFixture(source: string, fetcher: typeof fetch = fetch): Promise<LibraryFixture> {
  const answer = await answerOf(fetcher, `/api/library/light?source=${encodeURIComponent(source)}`, `"${source}" is no light of the lists.`);
  return (await answer.json()) as LibraryFixture;
}

/**
 * Other names of makers, which people search by: ADJ is what American DJ has been called since
 * 2014, and the libraries still call it American DJ.
 */
const MAKER_ALIASES: Readonly<Record<string, string>> = {
  'american dj': 'adj',
  'high end systems': 'hes',
  'clay paky': 'claypaky',
};

/**
 * The lights whose maker and model hold every word of the text, the first 60. A word may also stand
 * for a maker by its other name (ADJ), and leave out the spaces and dashes: "flatpro" finds "Flat Pro".
 */
export function searchLibrary(entries: readonly LibraryEntry[], text: string): LibraryEntry[] {
  const words = text.toLowerCase().split(/\s+/).filter((word) => word !== '');
  if (words.length === 0) return [];
  return entries
    .filter((entry) => {
      const maker = entry.maker.toLowerCase();
      const name = `${maker} ${MAKER_ALIASES[maker] ?? ''} ${entry.model} ${entry.source}`.toLowerCase();
      const joined = name.replace(/[^a-z0-9]+/g, '');
      return words.every((word) => name.includes(word) || joined.includes(word.replace(/[^a-z0-9]+/g, '') || word));
    })
    .slice(0, 60);
}

// The answer of the desk program, or an error that says what went wrong: `missing` for a 404.
async function answerOf(fetcher: typeof fetch, url: string, missing?: string): Promise<Response> {
  let answer: Response;
  try {
    answer = await fetcher(url);
  } catch {
    throw new Error('The desk program does not answer.');
  }
  if (answer.status === 404) {
    throw new Error(missing ?? 'The desk program is older than this page and carries no lists of lights: start the newest Lunet.');
  }
  if (!answer.ok) throw new Error(`The desk program answered ${answer.status}.`);
  return answer;
}

function forgetEarlierCaches(): void {
  try {
    for (const key of EARLIER_CACHE_KEYS) localStorage.removeItem(key);
  } catch {
    // a browser without storage kept nothing
  }
}
