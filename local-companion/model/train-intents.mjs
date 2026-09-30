import fs from 'node:fs';
import {examples} from '../core/seed.mjs';
import {ngrams} from '../core/ngrams.mjs';
const labels=Object.keys(examples), classes={};let vocab=new Set();
for(const label of labels){let counts={},total=0;for(const sample of examples[label])for(const gram of ngrams(sample)){counts[gram]=(counts[gram]||0)+1;vocab.add(gram);total++}classes[label]={counts,total,n:examples[label].length}}
const doc={kind:'AethexFlow char-ngram Multinomial Naive Bayes',version:1,labels,vocabularySize:vocab.size,classes,trainedExamples:Object.values(examples).reduce((n,a)=>n+a.length,0)};
fs.writeFileSync(new URL('./intent-weights.json',import.meta.url),JSON.stringify(doc));
console.log(`Trained ${labels.length} intents on ${doc.trainedExamples} examples, ${doc.vocabularySize} grams.`);
