"""Independently validate the edited OOXML packages produced by the JS tests."""
import posixpath
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / 'test-results'
NS = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
      'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
for filename in ['batch-edit-combined.docx', 'batch-edit-original.docx', 'batch-edit-date-only.docx']:
    with zipfile.ZipFile(ROOT / filename) as package:
        names = set(package.namelist())
        assert package.testzip() is None
        for name in names:
            if name.endswith(('.xml', '.rels')):
                ET.fromstring(package.read(name))
            if name.endswith('.rels'):
                owner = name.replace('_rels/', '').removesuffix('.rels')
                for rel in ET.fromstring(package.read(name)):
                    if rel.get('TargetMode') != 'External':
                        target = rel.get('Target')
                        resolved = target.lstrip('/') if target.startswith('/') else posixpath.normpath(posixpath.join(posixpath.dirname(owner), target))
                        assert resolved in names, (name, resolved)
        doc = ET.fromstring(package.read('word/document.xml'))
        if filename == 'batch-edit-combined.docx':
            types = ET.fromstring(package.read('[Content_Types].xml'))
            for suffix in ['wordprocessingml.document.main+xml', 'core-properties+xml']:
                assert sum(t.get('ContentType', '').endswith(suffix) for t in types) == 1
            sections = doc.findall('.//w:sectPr', NS)
            assert len(sections) == 3
            assert [s.find('w:pgMar', NS).get('{'+NS['w']+'}left') for s in sections] == ['1440', '1200', '1440']
            rels = {r.get('Id'): r for r in ET.fromstring(package.read('word/_rels/document.xml.rels'))}
            for section, expected in zip(sections, ['', 'ONLY SECOND HEADER', '']):
                refs = section.findall('w:headerReference', NS)
                ref = next((r for r in refs if r.get('{'+NS['w']+'}type') == 'default'), None)
                actual = ''
                if ref is not None:
                    target = rels[ref.get('{'+NS['r']+'}id')].get('Target')
                    part = target.lstrip('/') if target.startswith('/') else 'word/'+target
                    actual = ''.join(ET.fromstring(package.read(part)).itertext())
                assert actual == expected, (actual, expected)
            ids = [r.get('Id') for r in rels.values()]
            assert len(set(ids)) == len(ids)
            style_ids = {s.get('{'+NS['w']+'}styleId') for s in ET.fromstring(package.read('word/styles.xml')).findall('w:style', NS)}
            for style in doc.findall('.//w:pStyle', NS):
                assert style.get('{'+NS['w']+'}val') in style_ids
        print(filename, 'XML, resources, section settings and references validated')
