export const kinds = [
  "ID proof",
  "Address proof",
  "Photograph",
  "Learner licence",
  "Signature",
] as const;

export const maxFileBytes = 4 * 1024 * 1024;
export function allowedSize(size:number){
  return Number.isSafeInteger(size) && size>0 && size<=maxFileBytes;
}
