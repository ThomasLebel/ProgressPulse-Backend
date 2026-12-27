/** Pour chercher un texte tel quel, sans que ses caractères spéciaux soient interprétés. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
