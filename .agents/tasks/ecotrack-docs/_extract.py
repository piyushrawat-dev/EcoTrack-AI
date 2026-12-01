import zipfile, re, sys
base = r'C:\Users\Piyush_Rawat\Downloads\EcoTrack AI\Internship PPT'
out = open(r'C:\Users\Piyush_Rawat\Downloads\EcoTrack AI\.agents\tasks\ecotrack-docs\_old.txt', 'w', encoding='utf-8')
for f in ['Internship Report - Piyush Rawat.docx', 'front page intership report.docx']:
    z = zipfile.ZipFile(base + '\\' + f)
    x = z.read('word/document.xml').decode('utf8')
    out.write('===== %s media=%s\n' % (f, [n for n in z.namelist() if 'media' in n]))
    for p in re.findall(r'<w:p[ >].*?</w:p>', x, flags=re.S):
        t = ''.join(re.findall(r'<w:t[^>]*>([^<]*)</w:t>', p))
        st = re.search(r'w:pStyle w:val="([^"]+)"', p)
        img = 'IMG' if '<w:drawing' in p or '<w:pict' in p else ''
        if t.strip() or img:
            out.write((('[' + st.group(1) + '] ') if st else '') + img + ' ' + t + '\n')
for mod in ('pypdf', 'PyPDF2', 'fitz'):
    try:
        m = __import__(mod); out.write('PDFLIB ' + mod + '\n'); break
    except Exception:
        pass
