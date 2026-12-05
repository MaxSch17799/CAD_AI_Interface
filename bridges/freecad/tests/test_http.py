"""Exercise the actual HTTP/auth boundary with a fake dispatcher, not FreeCAD."""
import http.client
import json
import threading
import unittest
from test_bridge import bridge


class Dispatcher:
    def __init__(self):
        self.calls=[]
    def call(self, operation, request=None):
        self.calls.append(operation)
        return dict(documentId='PlateA')


class HttpTests(unittest.TestCase):
    def setUp(self):
        self.dispatcher=Dispatcher()
        self.server=bridge.ThreadingHTTPServer(('127.0.0.1',0),bridge.make_handler(self.dispatcher,'a'*64,'freecad:123'))
        self.thread=threading.Thread(target=self.server.serve_forever,daemon=True)
        self.thread.start()
    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
    def request(self,method,path,body=None,headers=None):
        connection=http.client.HTTPConnection('127.0.0.1',self.server.server_port,timeout=3)
        connection.request(method,path,body,headers or {})
        response=connection.getresponse()
        value=response.status,json.loads(response.read())
        connection.close()
        return value
    def test_requires_auth_before_dispatch(self):
        status,_=self.request('GET','/health')
        self.assertEqual(status,401)
        self.assertEqual(self.dispatcher.calls,[])
    def test_denies_browser_origin_even_with_token(self):
        status,_=self.request('GET','/health',headers=dict(Authorization='Bearer '+'a'*64,Origin='https://untrusted.example'))
        self.assertEqual(status,403)
        self.assertEqual(self.dispatcher.calls,[])
    def test_bound_native_request_roundtrip(self):
        body=json.dumps(dict(operation='get_model_state',arguments={},taskId='task',binding=dict(sessionId='freecad:123',documentId='PlateA')))
        status,value=self.request('POST','/execute',body,{'Authorization':'Bearer '+'a'*64,'Content-Type':'application/json'})
        self.assertEqual(status,200)
        self.assertTrue(value['ok'])
        self.assertEqual(value['data']['documentId'],'PlateA')
        self.assertEqual(self.dispatcher.calls,['get_model_state'])
    def test_invalid_operation_cannot_reach_dispatcher(self):
        body=json.dumps(dict(operation='execute_python',arguments={},taskId='task',binding=dict(sessionId='freecad:123',documentId='PlateA')))
        _,value=self.request('POST','/execute',body,{'Authorization':'Bearer '+'a'*64,'Content-Type':'application/json'})
        self.assertFalse(value['ok'])
        self.assertEqual(self.dispatcher.calls,[])
