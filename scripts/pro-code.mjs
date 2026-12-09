#!/usr/bin/env node
/** 12 adet Yol Pro kodu üretir; data/pro-codes.txt + data/pro-hashes.json */
import crypto from "node:crypto";
import { writeFileSync } from "node:fs";
const chars="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const rnd=n=>Array.from({length:n},()=>chars[crypto.randomInt(chars.length)]).join("");
const codes=[];
for(let i=0;i<12;i++){
  const c=`YOL-${rnd(4)}-${rnd(4)}`;
  codes.push(c);
}
const hashes=codes.map(c=>crypto.createHash("sha256").update(c).digest("hex"));
writeFileSync("data/pro-codes.txt",codes.join("\n")+"\n");
writeFileSync("data/pro-hashes.json",JSON.stringify(hashes,null,2));
console.log(codes.join("\n"));
