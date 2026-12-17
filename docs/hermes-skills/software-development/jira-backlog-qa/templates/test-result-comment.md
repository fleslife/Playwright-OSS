# TEST RESULT by AI — bentuk komentar yang dipakai ticket QA OSS

Isi komentar mengikuti bentuk ini supaya verdict bisa dibandingkan antar-run dan reviewer
langsung melihat AC mana yang merah.

```markdown
# TEST RESULT by AI
Test Date: <ddMMyyyy>
Test Environment: Staging
Test Status: PASSED | FAILED
Test Evidence:

| No. | Test Scenario | Status | Test Evidence |
| --- | --- | --- | --- |
| 1 | <kalimat AC apa adanya> | PASSED | <ringkas bukti / nama screenshot> |
| 2 | <kalimat AC apa adanya> | FAILED | <apa yang terlihat + screenshot> |
| 8 | Compare UI #1 | PASSED | <screenshot> |

Monitor @<PIC FE>.
Cc: @<queue terkait>
```

Aturan:

- Header selalu `TEST RESULT by AI` (bukan `TEST RESULT`) — penanda bahwa hasil uji dihasilkan agen,
  supaya reviewer bisa membedakannya dari komentar hasil uji manual.
- `Test Status` = `FAILED` bila ada minimal satu baris FAILED, walau sisanya PASSED.
- `Test Date` memakai format `ddMMyyyy` seperti komentar sebelumnya.
- Baris `Compare UI #n` dipisah dari baris AC; satu baris per layar/state desain.
- Baris `Monitor`/`Cc` menyebut PIC FE dan pihak yang di-cc; sesuaikan dengan ticket.

## Komentar ke `connectors__jira__ADD_COMMENT`

Tool ini **menerima markdown** (heading, bold, list, tabel pipe) dan mengonversinya sendiri ke ADF —
tabel pipe terverifikasi ter-render sebagai tabel ADF yang benar (dicek balik lewat
`LIST_ISSUE_COMMENTS`: node `table/tableRow/tableCell`). Jadi markdown di atas cukup dikirim apa adanya.
Skeleton ADF di bawah hanya perlu kalau butuh kontrol penuh (warna teks, media inline, colwidth):

```json
{
  "type": "doc",
  "version": 1,
  "content": [
    {"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": "TEST RESULT by AI"}]},
    {"type": "paragraph", "content": [{"type": "text", "text": "Test Date: 27112026 | Test Environment: Staging | Test Status: FAILED"}]},
    {"type": "table", "content": [
      {"type": "tableRow", "content": [
        {"type": "tableHeader", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "No."}]}]},
        {"type": "tableHeader", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Test Scenario"}]}]},
        {"type": "tableHeader", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Status"}]}]},
        {"type": "tableHeader", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Test Evidence"}]}]}
      ]},
      {"type": "tableRow", "content": [
        {"type": "tableCell", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "1"}]}]},
        {"type": "tableCell", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "<AC>"}]}]},
        {"type": "tableCell", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "FAILED"}]}]},
        {"type": "tableCell", "content": [{"type": "paragraph", "content": [{"type": "text", "text": "<bukti>"}]}]}
      ]}
    ]}
  ]
}
```

Gambar bukti diunggah lebih dulu dengan `connectors__jira__ADD_ATTACHMENT`; komentar hanya
menyebut nama file atau "lihat lampiran" (ADF `media` node butuh id dari attachment yang sudah
terpasang).
