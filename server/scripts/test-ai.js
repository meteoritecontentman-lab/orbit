/**
 * Quick smoke test: verifies your key + model actually work.
 *   npm run test:ai
 */
import '../src/env.js';
import { reactToMessage, generateFeedPosts, aiStatus } from '../src/ai.js';

const status = aiStatus();
console.log('model:', status.model, '| key:', status.enabled ? 'found' : 'MISSING');

if (!status.enabled) {
  console.log('\nAdd DEEPSEEK_API_KEY to server/.env first.');
  process.exit(1);
}

const reaction = await reactToMessage({
  kind: 'comment',
  author: '@marcus_bell',
  text: "ngl this is kinda wack. he didn't even do anything to you",
  energy: 22,
  post: {
    author: '@noah_vance',
    text: 'john posted another "day in my life" vlog. 4 views. 3 of them were him 💀',
  },
  recent: [],
});

console.log('\nreaction:', JSON.stringify(reaction, null, 2));

const feed = await generateFeedPosts();
console.log('\nfeed:', JSON.stringify(feed, null, 2));
