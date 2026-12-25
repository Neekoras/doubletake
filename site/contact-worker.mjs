import {prepareSlice,fileLimit} from './slice-contact.mjs';

let inspect;
self.onmessage=async({data:{file,setup,indices}})=>{
  try {
    if (file) {
      if (file.size>fileLimit) throw Error('Choose a text G-code file up to 24 MiB.');
      inspect=prepareSlice(await file.text(),setup);
    }
    self.postMessage(inspect(indices));
  } catch (error) {
    self.postMessage({error:error.message || 'Could not read this slice.'});
  }
};
