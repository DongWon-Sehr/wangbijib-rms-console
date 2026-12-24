// Same alias as the API's reservation Telegram / push titles (notification-and-template-policy 1.2): "왕비집 명동중앙점" → "중앙점",
// "왕비집 종로점" → "종로점", "한식왕비집 을지로점" → "한식 을지로점", "왕비집 시청무교점" → "시청점"; full name if nothing is left.
export function shortBranchName(nameKo: string): string {
  const short = nameKo.startsWith('왕비집 명동') ? nameKo.slice('왕비집 명동'.length) : nameKo.replace('왕비집', ' ');
  return short.replace(/\s+/g, ' ').trim().replace(/^시청무교점$/, '시청점') || nameKo;
}
