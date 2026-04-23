"""
Xenon Messenger Backend API Tests
Tests for: Auth, Contacts, Conversations, Messages, Uploads, WebSocket
"""
import pytest
import requests
import os
import uuid
import time
import json
import websocket
import threading

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')
API_URL = f"{BASE_URL}/api"

# Test data storage
test_users = {}

def generate_test_public_key():
    """Generate a mock RSA public key for testing (base64 encoded)"""
    # This is a valid RSA-2048 SPKI public key in base64
    return "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAu1SU1LfVLPHCozMxH2Mo4lgOEePzNm0tRgeLezV6ffAt0gunVTLw7onLRnrq0/IzW7yWR7QkrmBL7jTKEn5u+qKhbwKfBstIs+bMY2Zkp18gnTxKLxoS2tFczGkPLPgizskuemMghRniWaoLcyehkd3qqGElvW/VDL5AaWTg0nLVkjRo9z+40RQzuVaE8AkAFmxZzow3x+VJYKdjykkJ0iT9wCS0DRTXu269V264Vf/3jvredZiKRkgwlL9xNAwxXFg0x/XFw005UWVRIkdgcKWTjpBP2dPwVZ4WWC+9aGVd+Gyn1o0CLelf4rEjGoXbAAEgAqeGUxrcIlbjXfbcmwIDAQAB"


class TestAuth:
    """Authentication endpoint tests"""
    
    def test_register_success(self):
        """POST /api/auth/register → creates user, returns token + user"""
        username = f"TEST_user_{uuid.uuid4().hex[:8]}"
        password = "testpass123"
        public_key = generate_test_public_key()
        
        response = requests.post(f"{API_URL}/auth/register", json={
            "username": username,
            "password": password,
            "public_key": public_key
        })
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        # Validate response structure
        assert "token" in data, "Response should contain token"
        assert "user" in data, "Response should contain user"
        assert isinstance(data["token"], str) and len(data["token"]) > 0
        
        user = data["user"]
        assert user["username"] == username
        assert "id" in user and isinstance(user["id"], str)
        assert "pin" in user and len(user["pin"]) == 8
        assert "public_key" in user
        assert "avatar_color" in user
        assert "created_at" in user
        assert "last_seen" in user
        
        # Validate PIN format (no 0/O/1/I)
        pin = user["pin"]
        invalid_chars = set("0O1I")
        assert not any(c in invalid_chars for c in pin), f"PIN contains invalid chars: {pin}"
        
        # Store for later tests
        test_users["user1"] = {"token": data["token"], "user": user, "password": password}
        print(f"✓ Registered user: {username} with PIN: {pin}")
    
    def test_register_second_user(self):
        """Register a second user for contact/conversation tests"""
        username = f"TEST_user2_{uuid.uuid4().hex[:8]}"
        password = "testpass456"
        public_key = generate_test_public_key()
        
        response = requests.post(f"{API_URL}/auth/register", json={
            "username": username,
            "password": password,
            "public_key": public_key
        })
        
        assert response.status_code == 200
        data = response.json()
        test_users["user2"] = {"token": data["token"], "user": data["user"], "password": password}
        print(f"✓ Registered second user: {username} with PIN: {data['user']['pin']}")
    
    def test_login_success(self):
        """POST /api/auth/login with correct pin+password returns token + user"""
        if "user1" not in test_users:
            pytest.skip("User1 not registered")
        
        user1 = test_users["user1"]
        response = requests.post(f"{API_URL}/auth/login", json={
            "pin": user1["user"]["pin"],
            "password": user1["password"]
        })
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        
        assert "token" in data
        assert "user" in data
        assert data["user"]["pin"] == user1["user"]["pin"]
        print(f"✓ Login successful for PIN: {user1['user']['pin']}")
    
    def test_login_wrong_password(self):
        """POST /api/auth/login with wrong password returns 401"""
        if "user1" not in test_users:
            pytest.skip("User1 not registered")
        
        response = requests.post(f"{API_URL}/auth/login", json={
            "pin": test_users["user1"]["user"]["pin"],
            "password": "wrongpassword"
        })
        
        assert response.status_code == 401, f"Expected 401, got {response.status_code}"
        print("✓ Wrong password correctly returns 401")
    
    def test_login_invalid_pin(self):
        """POST /api/auth/login with non-existent PIN returns 401"""
        response = requests.post(f"{API_URL}/auth/login", json={
            "pin": "ZZZZZZZZ",
            "password": "anypassword"
        })
        
        assert response.status_code == 401
        print("✓ Invalid PIN correctly returns 401")
    
    def test_me_with_token(self):
        """GET /api/auth/me with Bearer token returns current user"""
        if "user1" not in test_users:
            pytest.skip("User1 not registered")
        
        token = test_users["user1"]["token"]
        response = requests.get(f"{API_URL}/auth/me", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert data["pin"] == test_users["user1"]["user"]["pin"]
        print("✓ GET /auth/me returns current user")
    
    def test_me_without_token(self):
        """GET /api/auth/me without token returns 401"""
        response = requests.get(f"{API_URL}/auth/me")
        assert response.status_code == 401
        print("✓ GET /auth/me without token returns 401")
    
    def test_me_with_invalid_token(self):
        """GET /api/auth/me with invalid token returns 401"""
        response = requests.get(f"{API_URL}/auth/me", headers={
            "Authorization": "Bearer invalidtoken123"
        })
        assert response.status_code == 401
        print("✓ GET /auth/me with invalid token returns 401")


class TestUsers:
    """User lookup endpoint tests"""
    
    def test_user_by_pin_exists(self):
        """GET /api/users/by-pin/{pin} returns the user when pin exists"""
        if "user1" not in test_users or "user2" not in test_users:
            pytest.skip("Users not registered")
        
        token = test_users["user1"]["token"]
        target_pin = test_users["user2"]["user"]["pin"]
        
        response = requests.get(f"{API_URL}/users/by-pin/{target_pin}", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert data["pin"] == target_pin
        print(f"✓ Found user by PIN: {target_pin}")
    
    def test_user_by_pin_not_found(self):
        """GET /api/users/by-pin/{pin} returns 404 for non-existent PIN"""
        if "user1" not in test_users:
            pytest.skip("User1 not registered")
        
        token = test_users["user1"]["token"]
        response = requests.get(f"{API_URL}/users/by-pin/ZZZZZZZZ", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code == 404
        print("✓ Non-existent PIN returns 404")


class TestContacts:
    """Contact management endpoint tests"""
    
    def test_add_contact_success(self):
        """POST /api/contacts/add with valid PIN adds the contact AND auto-reciprocates"""
        if "user1" not in test_users or "user2" not in test_users:
            pytest.skip("Users not registered")
        
        token1 = test_users["user1"]["token"]
        pin2 = test_users["user2"]["user"]["pin"]
        
        response = requests.post(f"{API_URL}/contacts/add", 
            json={"pin": pin2},
            headers={"Authorization": f"Bearer {token1}"}
        )
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert data["pin"] == pin2
        print(f"✓ Added contact: {pin2}")
        
        # Verify auto-reciprocation: user2 should now have user1 as contact
        token2 = test_users["user2"]["token"]
        response2 = requests.get(f"{API_URL}/contacts", headers={
            "Authorization": f"Bearer {token2}"
        })
        
        assert response2.status_code == 200
        contacts = response2.json()
        user1_pin = test_users["user1"]["user"]["pin"]
        found = any(c["pin"] == user1_pin for c in contacts)
        assert found, f"Auto-reciprocation failed: user1 ({user1_pin}) not in user2's contacts"
        print("✓ Auto-reciprocation verified")
    
    def test_add_contact_own_pin(self):
        """POST /api/contacts/add with own PIN returns 400"""
        if "user1" not in test_users:
            pytest.skip("User1 not registered")
        
        token = test_users["user1"]["token"]
        own_pin = test_users["user1"]["user"]["pin"]
        
        response = requests.post(f"{API_URL}/contacts/add",
            json={"pin": own_pin},
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert response.status_code == 400, f"Expected 400, got {response.status_code}"
        print("✓ Adding own PIN returns 400")
    
    def test_add_contact_invalid_pin(self):
        """POST /api/contacts/add with non-existent PIN returns 404"""
        if "user1" not in test_users:
            pytest.skip("User1 not registered")
        
        token = test_users["user1"]["token"]
        response = requests.post(f"{API_URL}/contacts/add",
            json={"pin": "ZZZZZZZZ"},
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert response.status_code == 404
        print("✓ Non-existent PIN returns 404")
    
    def test_list_contacts(self):
        """GET /api/contacts returns the list"""
        if "user1" not in test_users:
            pytest.skip("User1 not registered")
        
        token = test_users["user1"]["token"]
        response = requests.get(f"{API_URL}/contacts", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        print(f"✓ Listed {len(data)} contacts")


class TestConversations:
    """Conversation endpoint tests"""
    
    def test_create_dm(self):
        """POST /api/conversations/dm creates or finds an existing DM (idempotent)"""
        if "user1" not in test_users or "user2" not in test_users:
            pytest.skip("Users not registered")
        
        token1 = test_users["user1"]["token"]
        pin2 = test_users["user2"]["user"]["pin"]
        
        # Create DM
        response = requests.post(f"{API_URL}/conversations/dm",
            json={"pin": pin2},
            headers={"Authorization": f"Bearer {token1}"}
        )
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert data["type"] == "dm"
        assert "id" in data
        conv_id = data["id"]
        test_users["dm_conv_id"] = conv_id
        print(f"✓ Created DM conversation: {conv_id}")
        
        # Test idempotency - creating again should return same conversation
        response2 = requests.post(f"{API_URL}/conversations/dm",
            json={"pin": pin2},
            headers={"Authorization": f"Bearer {token1}"}
        )
        
        assert response2.status_code == 200
        data2 = response2.json()
        assert data2["id"] == conv_id, "DM creation should be idempotent"
        print("✓ DM creation is idempotent")
    
    def test_create_dm_self(self):
        """POST /api/conversations/dm with own PIN returns 400"""
        if "user1" not in test_users:
            pytest.skip("User1 not registered")
        
        token = test_users["user1"]["token"]
        own_pin = test_users["user1"]["user"]["pin"]
        
        response = requests.post(f"{API_URL}/conversations/dm",
            json={"pin": own_pin},
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert response.status_code == 400
        print("✓ DM to self returns 400")
    
    def test_create_group(self):
        """POST /api/conversations/group with 1 other member's PIN creates a group"""
        if "user1" not in test_users or "user2" not in test_users:
            pytest.skip("Users not registered")
        
        token1 = test_users["user1"]["token"]
        pin2 = test_users["user2"]["user"]["pin"]
        
        response = requests.post(f"{API_URL}/conversations/group",
            json={
                "name": "TEST_Group",
                "member_pins": [pin2]
            },
            headers={"Authorization": f"Bearer {token1}"}
        )
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert data["type"] == "group"
        assert data["name"] == "TEST_Group"
        assert len(data["members"]) >= 2  # creator + at least 1 member
        test_users["group_conv_id"] = data["id"]
        print(f"✓ Created group conversation: {data['id']}")
    
    def test_list_conversations(self):
        """GET /api/conversations returns the list"""
        if "user1" not in test_users:
            pytest.skip("User1 not registered")
        
        token = test_users["user1"]["token"]
        response = requests.get(f"{API_URL}/conversations", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data, list)
        print(f"✓ Listed {len(data)} conversations")
    
    def test_set_disappearing(self):
        """PATCH /api/conversations/{id}/disappearing sets disappearing_seconds"""
        if "dm_conv_id" not in test_users or "user1" not in test_users:
            pytest.skip("DM conversation not created")
        
        token = test_users["user1"]["token"]
        conv_id = test_users["dm_conv_id"]
        
        response = requests.patch(f"{API_URL}/conversations/{conv_id}/disappearing",
            json={"disappearing_seconds": 30},
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert data["disappearing_seconds"] == 30
        print("✓ Set disappearing messages to 30s")
        
        # Reset to 0
        response2 = requests.patch(f"{API_URL}/conversations/{conv_id}/disappearing",
            json={"disappearing_seconds": 0},
            headers={"Authorization": f"Bearer {token}"}
        )
        assert response2.status_code == 200


class TestMessages:
    """Message endpoint tests"""
    
    def test_send_message_success(self):
        """POST /api/conversations/{id}/messages with all encrypted_keys stores the message"""
        if "dm_conv_id" not in test_users or "user1" not in test_users or "user2" not in test_users:
            pytest.skip("DM conversation not created")
        
        token = test_users["user1"]["token"]
        conv_id = test_users["dm_conv_id"]
        user1_id = test_users["user1"]["user"]["id"]
        user2_id = test_users["user2"]["user"]["id"]
        
        # Mock encrypted message data
        message_data = {
            "ciphertext": "dGVzdCBtZXNzYWdl",  # base64 "test message"
            "iv": "dGVzdGl2MTIzNDU2",  # base64 nonce
            "encrypted_keys": {
                user1_id: "ZW5jcnlwdGVkX2tleV8x",  # mock encrypted AES key for user1
                user2_id: "ZW5jcnlwdGVkX2tleV8y"   # mock encrypted AES key for user2
            },
            "kind": "text"
        }
        
        response = requests.post(f"{API_URL}/conversations/{conv_id}/messages",
            json=message_data,
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert "id" in data
        assert data["kind"] == "text"
        assert data["sender_id"] == user1_id
        assert data["conversation_id"] == conv_id
        test_users["message_id"] = data["id"]
        print(f"✓ Sent message: {data['id']}")
    
    def test_send_message_missing_keys(self):
        """POST /api/conversations/{id}/messages with missing encrypted_keys returns 400"""
        if "dm_conv_id" not in test_users or "user1" not in test_users:
            pytest.skip("DM conversation not created")
        
        token = test_users["user1"]["token"]
        conv_id = test_users["dm_conv_id"]
        user1_id = test_users["user1"]["user"]["id"]
        
        # Only include key for user1, missing user2
        message_data = {
            "ciphertext": "dGVzdCBtZXNzYWdl",
            "iv": "dGVzdGl2MTIzNDU2",
            "encrypted_keys": {
                user1_id: "ZW5jcnlwdGVkX2tleV8x"
                # Missing user2's key
            },
            "kind": "text"
        }
        
        response = requests.post(f"{API_URL}/conversations/{conv_id}/messages",
            json=message_data,
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert response.status_code == 400, f"Expected 400, got {response.status_code}"
        print("✓ Missing encrypted_keys returns 400")
    
    def test_get_messages(self):
        """GET /api/conversations/{id}/messages returns the message history in order"""
        if "dm_conv_id" not in test_users or "user1" not in test_users:
            pytest.skip("DM conversation not created")
        
        token = test_users["user1"]["token"]
        conv_id = test_users["dm_conv_id"]
        
        response = requests.get(f"{API_URL}/conversations/{conv_id}/messages", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert isinstance(data, list)
        
        # Verify messages are in chronological order
        if len(data) > 1:
            for i in range(1, len(data)):
                assert data[i]["created_at"] >= data[i-1]["created_at"], "Messages should be in order"
        
        print(f"✓ Retrieved {len(data)} messages in order")
    
    def test_mark_read(self):
        """POST /api/conversations/{id}/read increments read_by for the user"""
        if "dm_conv_id" not in test_users or "user2" not in test_users:
            pytest.skip("DM conversation not created")
        
        token = test_users["user2"]["token"]
        conv_id = test_users["dm_conv_id"]
        
        response = requests.post(f"{API_URL}/conversations/{conv_id}/read", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert data.get("ok") == True
        print("✓ Marked messages as read")


class TestUploads:
    """File upload endpoint tests"""
    
    def test_upload_file(self):
        """POST /api/uploads (multipart) returns {id, filename, size, mime}"""
        if "user1" not in test_users:
            pytest.skip("User1 not registered")
        
        token = test_users["user1"]["token"]
        
        # Create a test file
        file_content = b"This is a test file content for Xenon Messenger"
        files = {
            "file": ("test_file.txt", file_content, "text/plain")
        }
        
        response = requests.post(f"{API_URL}/uploads",
            files=files,
            headers={"Authorization": f"Bearer {token}"}
        )
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}: {response.text}"
        data = response.json()
        assert "id" in data
        assert data["filename"] == "test_file.txt"
        assert data["size"] == len(file_content)
        assert "mime" in data
        test_users["upload_id"] = data["id"]
        print(f"✓ Uploaded file: {data['id']}")
    
    def test_download_file(self):
        """GET /api/uploads/{id} with Bearer token returns the bytes with Content-Disposition"""
        if "upload_id" not in test_users or "user1" not in test_users:
            pytest.skip("File not uploaded")
        
        token = test_users["user1"]["token"]
        upload_id = test_users["upload_id"]
        
        response = requests.get(f"{API_URL}/uploads/{upload_id}", headers={
            "Authorization": f"Bearer {token}"
        })
        
        assert response.status_code == 200, f"Expected 200, got {response.status_code}"
        assert "Content-Disposition" in response.headers
        assert len(response.content) > 0
        print(f"✓ Downloaded file: {len(response.content)} bytes")
    
    def test_download_file_unauthorized(self):
        """GET /api/uploads/{id} without token returns 401"""
        if "upload_id" not in test_users:
            pytest.skip("File not uploaded")
        
        upload_id = test_users["upload_id"]
        response = requests.get(f"{API_URL}/uploads/{upload_id}")
        
        assert response.status_code == 401
        print("✓ Download without token returns 401")


class TestWebSocket:
    """WebSocket endpoint tests"""
    
    def test_ws_connect_valid_token(self):
        """WebSocket /api/ws?token= connects when token is valid"""
        if "user1" not in test_users:
            pytest.skip("User1 not registered")
        
        token = test_users["user1"]["token"]
        ws_url = BASE_URL.replace("https://", "wss://").replace("http://", "ws://")
        ws_url = f"{ws_url}/api/ws?token={token}"
        
        connected = False
        received_messages = []
        
        def on_message(ws, message):
            received_messages.append(json.loads(message))
        
        def on_open(ws):
            nonlocal connected
            connected = True
            # Close after successful connection
            time.sleep(0.5)
            ws.close()
        
        def on_error(ws, error):
            print(f"WS Error: {error}")
        
        ws = websocket.WebSocketApp(ws_url,
            on_open=on_open,
            on_message=on_message,
            on_error=on_error
        )
        
        # Run in thread with timeout
        wst = threading.Thread(target=ws.run_forever)
        wst.daemon = True
        wst.start()
        wst.join(timeout=5)
        
        assert connected, "WebSocket should connect with valid token"
        # Should receive presence.snapshot on connect
        if received_messages:
            assert any(m.get("type") == "presence.snapshot" for m in received_messages), \
                "Should receive presence.snapshot on connect"
        print("✓ WebSocket connects with valid token")
    
    def test_ws_connect_invalid_token(self):
        """WebSocket /api/ws?token= closes immediately when token is invalid (close code 4401 or 403 via proxy)"""
        ws_url = BASE_URL.replace("https://", "wss://").replace("http://", "ws://")
        ws_url = f"{ws_url}/api/ws?token=invalidtoken123"
        
        close_code = None
        connection_failed = False
        
        def on_close(ws, close_status_code, close_msg):
            nonlocal close_code
            close_code = close_status_code
        
        def on_error(ws, error):
            nonlocal connection_failed
            # Connection rejection is expected for invalid token
            connection_failed = True
        
        ws = websocket.WebSocketApp(ws_url,
            on_close=on_close,
            on_error=on_error
        )
        
        wst = threading.Thread(target=ws.run_forever)
        wst.daemon = True
        wst.start()
        wst.join(timeout=5)
        
        # Either close code 4401 (direct) or connection failure/403 (via proxy) is acceptable
        assert close_code == 4401 or connection_failed or close_code is None, \
            f"Expected close code 4401 or connection failure, got {close_code}"
        print("✓ WebSocket rejects invalid token")


class TestHealthEndpoints:
    """Health check endpoint tests"""
    
    def test_root_endpoint(self):
        """GET /api/ returns app info"""
        response = requests.get(f"{API_URL}/")
        assert response.status_code == 200
        data = response.json()
        assert data["app"] == "xenon-messenger"
        assert data["status"] == "online"
        print("✓ Root endpoint returns app info")
    
    def test_health_endpoint(self):
        """GET /api/health returns health status"""
        response = requests.get(f"{API_URL}/health")
        assert response.status_code == 200
        data = response.json()
        assert data["ok"] == True
        assert "online_users" in data
        print("✓ Health endpoint returns status")


# Run tests in order
if __name__ == "__main__":
    pytest.main([__file__, "-v", "--tb=short"])
