#!/usr/bin/env bash
# Lista ramas con trabajo que no está en `production` (lo que está publicado).
#
# Una rama cuenta como "sin publicar" si tiene commits cuyo parche no existe
# en production (git cherry) y alguno de esos commits toca un archivo que hoy
# está distinto en production. Así no salen ramas cuyo cambio ya llegó por
# otro camino (cherry-pick, otro PR) ni ramas solo atrasadas.
#
# Uso: unpublished-branches.sh [base]   (base por defecto: origin/production)
# Requiere un clone con historia completa (fetch-depth: 0).
# Escribe Markdown en stdout; código de salida 0 siempre.
set -euo pipefail

BASE="${1:-origin/production}"
IGNORE_RE='^(HEAD|production|dependabot/.*)$'
now=$(date +%s)
rows=()

for branch in $(git for-each-ref --format='%(refname:lstrip=3)' refs/remotes/origin/); do
  [[ "$branch" =~ $IGNORE_RE ]] && continue
  ref="origin/$branch"
  pending=()
  while read -r mark sha; do
    [ "$mark" = "+" ] || continue
    for f in $(git diff-tree --no-commit-id --name-only -r "$sha"); do
      if ! git diff --quiet "$BASE" "$ref" -- "$f" 2>/dev/null; then
        pending+=("$sha")
        break
      fi
    done
  done < <(git cherry "$BASE" "$ref" 2>/dev/null || true)

  [ "${#pending[@]}" -eq 0 ] && continue
  last=$(git log -1 --format=%ct "$ref")
  days=$(( (now - last) / 86400 ))
  subject=$(git log -1 --format=%s "${pending[0]}" | cut -c1-80)
  rows+=("$days|$branch|${#pending[@]}|$subject")
done

if [ "${#rows[@]}" -eq 0 ]; then
  echo "Todo el trabajo de las ramas está en \`production\`."
  exit 0
fi

echo "| Rama | Commits sin publicar | Último commit | Ejemplo |"
echo "| --- | --- | --- | --- |"
printf '%s\n' "${rows[@]}" | sort -t'|' -k1,1nr | while IFS='|' read -r days branch count subject; do
  subject=${subject//|/\\|}
  echo "| \`$branch\` | $count | hace $days días | $subject |"
done
