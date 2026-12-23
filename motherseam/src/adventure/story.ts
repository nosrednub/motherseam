// Story cards: a few lines over a pixel-art backdrop, at the opening, on entering a realm, on winning
// its core, and at the end. The story: the Wardens broke the Motherseam into four elemental cores and
// sealed them in vaults across four realms; the runner crosses the realms to make it whole.

import type { Theme } from '../core/level';
import type { Backdrop } from '../render/storyArt';

export interface StoryCard {
  id: string;
  title: string;
  lines: string[];
  theme: Theme;
  backdrop: Backdrop;
}

const CARDS: StoryCard[] = [
  {
    id: 'opening',
    title: 'The Motherseam',
    theme: 'jungle',
    backdrop: 'lode',
    lines: [
      'The Motherseam was the golden heart of the world.',
      'Earth, water, fire and air were all bound up in it.',
      'The Wardens broke it into four cores',
      'and sealed each one in a vault, in a realm of its own.',
      'Cross the four realms. Bring the cores home. Make the seam whole.',
    ],
  },
  {
    id: 'enter-earth',
    title: 'Earth: the Jungle Ruins',
    theme: 'jungle',
    backdrop: 'jungle',
    lines: [
      'The first realm is old stone under the jungle:',
      'terraces, a river gorge, and a mountain.',
      'The Earth core is sealed at the top of the mountain,',
      'behind a barred gate. One of the vaults holds its key.',
    ],
  },
  {
    id: 'core-earth',
    title: 'The Earth Core',
    theme: 'jungle',
    backdrop: 'core',
    lines: [
      'The first piece of the seam is yours.',
      'With it you found a Pickaxe. Cracked walls give way to it,',
      'and you dig faster in the vaults.',
      'There was a cracked wall south of the clearing where you began.',
    ],
  },
  {
    id: 'garden-note',
    title: 'The Sky Garden',
    theme: 'frost',
    backdrop: 'jungle',
    lines: ['A test garden: lava, deep water and a dead updraft,', 'each waiting for the relic that answers it.'],
  },
];

export function getCard(id: string): StoryCard | undefined {
  return CARDS.find((c) => c.id === id);
}
