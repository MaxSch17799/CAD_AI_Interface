import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from geometry_inspection import inspect_geometry, InspectionError


class Session:
    def __init__(self):
        self._reading = 0
        self.stamp = 12
        self._model = SimpleNamespace(GetUpdateStamp=lambda: self.stamp, ConfigurationManager=SimpleNamespace(ActiveConfiguration=SimpleNamespace(Name='Default')))
        self.face_reads, self.dimension_features = [], []
        self.body = SimpleNamespace(Name='First solid', GetEdges=lambda: list(range(120)))
    def _require_part(self):
        assert self._reading > 0  # must not activate a document to inspect it
    def _solid_body(self): return self.body
    def _body_faces(self, body): return list(range(120))
    def _face_entry(self, index, face):
        self.face_reads.append(index)
        return dict(index=index, area_mm2=10)
    def _edge_entry(self, index, edge): return dict(index=index, start_mm=[0, 0, 0])
    def _persist_refs(self, values): return list(values)
    def _feature_edges(self, feature): return [2, 10, 50, 90]
    def _iter_features(self): return iter(range(500))
    def _dimension_entries(self, feature):
        self.dimension_features.append(feature)
        return [dict(name='D1@F'+str(feature), value=feature, unit='mm')]
    def get_mass_properties(self): return dict(mass_properties=dict(volume_mm3=100))


class GeometryInspectionTests(unittest.TestCase):
    def test_faces_are_bounded_and_continuation_keeps_native_indices(self):
        session = Session()
        page = inspect_geometry(session, dict(kind='faces', limit=10))
        self.assertEqual(session.face_reads, list(range(10)))
        self.assertEqual(page['totalCount'], 120)
        self.assertEqual(page['nextOffset'], 10)
        page2 = inspect_geometry(session, dict(kind='faces', limit=10, offset=page['nextOffset'], updateStamp=page['updateStamp'], configuration=page['configuration']))
        self.assertEqual(page2['faces'][0]['index'], 10)
        self.assertEqual(page2['bodyName'], 'First solid')
        self.assertEqual(session._reading, 0)

    def test_filtered_edges_keep_whole_body_indices(self):
        page = inspect_geometry(Session(), dict(kind='edges', feature='Feature', limit=2))
        self.assertEqual([row['index'] for row in page['edges']], [2, 10])
        self.assertEqual(page['totalCount'], 4)
        self.assertNotIn('start_mm', page['edges'][0])

    def test_dimensions_stop_after_page_and_lookahead(self):
        session = Session()
        page = inspect_geometry(session, dict(kind='dimensions', limit=5))
        self.assertEqual(len(session.dimension_features), 6)
        self.assertEqual(len(page['dimensions']), 5)
        self.assertTrue(page['hasMore'])

    def test_dimension_continuation_reuses_only_unchanged_document_inventory(self):
        session, cache = Session(), {}
        first = inspect_geometry(session, dict(kind='dimensions', limit=5), dimension_cache=cache, cache_key='doc-one')
        second = inspect_geometry(session, dict(kind='dimensions', offset=5, limit=5, updateStamp=first['updateStamp'], configuration=first['configuration']), dimension_cache=cache, cache_key='doc-one')
        self.assertEqual(len(session.dimension_features), 11)  # not 6 + 11 full rescans
        self.assertEqual(second['dimensions'][0]['name'], 'D1@F5')
        session.stamp += 1
        inspect_geometry(session, dict(kind='dimensions', limit=5), dimension_cache=cache, cache_key='doc-one')
        self.assertEqual(len(session.dimension_features), 17)
        self.assertEqual(len(cache), 1)

    def test_stale_pages_and_mid_read_changes_return_no_page(self):
        session = Session()
        for args in (dict(kind='faces', offset=5), dict(kind='faces', updateStamp=1), dict(kind='faces', configuration='Other')):
            with self.assertRaises(InspectionError): inspect_geometry(session, args)
        read = session._face_entry
        def changed(index, face):
            session.stamp += 1
            return read(index, face)
        session._face_entry = changed
        with self.assertRaisesRegex(InspectionError, 'changed during'): inspect_geometry(session, dict(kind='faces', limit=2))
        self.assertEqual(session._reading, 0)

    def test_cancellation_and_invalid_limits_do_not_scan_geometry(self):
        session = Session()
        for limit in (True, 0, 101):
            with self.assertRaises(InspectionError): inspect_geometry(session, dict(kind='faces', limit=limit))
        with self.assertRaisesRegex(InspectionError, 'cancelled'): inspect_geometry(session, dict(kind='faces'), cancelled=lambda: True)
        self.assertEqual(session.face_reads, [])
        self.assertEqual(session._reading, 0)

    def test_mass_has_no_pagination_and_still_checks_revision(self):
        value = inspect_geometry(Session(), dict(kind='mass'))
        self.assertEqual(value['mass_properties']['volume_mm3'], 100)
        self.assertEqual(value['updateStamp'], 12)


if __name__ == '__main__': unittest.main()
