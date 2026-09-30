import fs from 'node:fs';
import {ngrams} from './ngrams.mjs';
export {ngrams};
const weights=JSON.parse(fs.readFileSync(new URL('../model/intent-weights.json',import.meta.url),'utf8'));
export function predict(text){const g=ngrams(text);let scores=[];const N=weights.labels.reduce((n,l)=>n+weights.classes[l].n,0);for(const label of weights.labels){const c=weights.classes[label];let score=Math.log(c.n/N);for(const gram of g)score+=Math.log(((c.counts[gram]||0)+1)/(c.total+weights.vocabularySize));scores.push({label,score})}scores.sort((a,b)=>b.score-a.score);const margin=scores[0].score-scores[1].score;return{label:scores[0].label,margin:+margin.toFixed(2),model:'aethex-char-ngram-v1'};}
