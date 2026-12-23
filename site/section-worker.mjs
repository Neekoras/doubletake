import { sections } from './sections.mjs';
self.onmessage=({data})=>self.postMessage(sections(data));
