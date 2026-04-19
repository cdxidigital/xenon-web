"""
Xenon Encrypt API Tests
Tests for text/file encryption, RSA key generation, and error handling
"""
import pytest
import requests
import os
import base64
import tempfile

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')
API_URL = f"{BASE_URL}/api"


class TestHealthAndAlgorithms:
    """Health check and algorithms endpoint tests"""
    
    def test_root_endpoint_returns_status(self):
        """GET /api/ returns app status JSON"""
        response = requests.get(f"{API_URL}/")
        assert response.status_code == 200
        data = response.json()
        assert data["app"] == "xenon-encrypt"
        assert data["status"] == "online"
        assert "version" in data
        print(f"✓ Root endpoint: {data}")
    
    def test_algorithms_endpoint(self):
        """GET /api/algorithms returns symmetric + asymmetric algorithms list"""
        response = requests.get(f"{API_URL}/algorithms")
        assert response.status_code == 200
        data = response.json()
        
        # Check symmetric algorithms
        assert "symmetric" in data
        symmetric_ids = [a["id"] for a in data["symmetric"]]
        assert "aes-256-gcm" in symmetric_ids
        assert "chacha20-poly1305" in symmetric_ids
        
        # Check asymmetric algorithms
        assert "asymmetric" in data
        asymmetric_ids = [a["id"] for a in data["asymmetric"]]
        assert "rsa-2048" in asymmetric_ids
        
        print(f"✓ Algorithms: symmetric={symmetric_ids}, asymmetric={asymmetric_ids}")


class TestTextEncryption:
    """Text encryption/decryption tests"""
    
    def test_encrypt_text_aes_256_gcm(self):
        """POST /api/encrypt/text with AES-256-GCM returns base64 ciphertext"""
        payload = {
            "plaintext": "Hello, Xenon Encrypt!",
            "password": "TestPassword123!",
            "algorithm": "aes-256-gcm"
        }
        response = requests.post(f"{API_URL}/encrypt/text", json=payload)
        assert response.status_code == 200
        data = response.json()
        
        assert "ciphertext" in data
        assert data["algorithm"] == "aes-256-gcm"
        assert data["bytes_out"] > 0
        
        # Verify it's valid base64
        decoded = base64.b64decode(data["ciphertext"])
        assert decoded[:6] == b"XENON1"  # Magic header
        
        print(f"✓ AES-256-GCM encrypt: {len(data['ciphertext'])} chars, {data['bytes_out']} bytes")
        return data["ciphertext"]
    
    def test_encrypt_text_chacha20_poly1305(self):
        """POST /api/encrypt/text with ChaCha20-Poly1305 returns base64 ciphertext"""
        payload = {
            "plaintext": "Hello, ChaCha20!",
            "password": "TestPassword123!",
            "algorithm": "chacha20-poly1305"
        }
        response = requests.post(f"{API_URL}/encrypt/text", json=payload)
        assert response.status_code == 200
        data = response.json()
        
        assert "ciphertext" in data
        assert data["algorithm"] == "chacha20-poly1305"
        assert data["bytes_out"] > 0
        
        print(f"✓ ChaCha20-Poly1305 encrypt: {len(data['ciphertext'])} chars, {data['bytes_out']} bytes")
        return data["ciphertext"]
    
    def test_decrypt_text_aes_256_gcm_roundtrip(self):
        """POST /api/decrypt/text successfully round-trips AES-256-GCM encrypted text"""
        plaintext = "Round-trip test for AES-256-GCM!"
        password = "SecurePassword456!"
        
        # Encrypt
        encrypt_response = requests.post(f"{API_URL}/encrypt/text", json={
            "plaintext": plaintext,
            "password": password,
            "algorithm": "aes-256-gcm"
        })
        assert encrypt_response.status_code == 200
        ciphertext = encrypt_response.json()["ciphertext"]
        
        # Decrypt
        decrypt_response = requests.post(f"{API_URL}/decrypt/text", json={
            "ciphertext": ciphertext,
            "password": password
        })
        assert decrypt_response.status_code == 200
        data = decrypt_response.json()
        
        assert data["plaintext"] == plaintext
        assert data["algorithm"] == "aes-256-gcm"
        
        print(f"✓ AES-256-GCM round-trip: '{plaintext}' → encrypted → '{data['plaintext']}'")
    
    def test_decrypt_text_chacha20_poly1305_roundtrip(self):
        """POST /api/decrypt/text successfully round-trips ChaCha20-Poly1305 encrypted text"""
        plaintext = "Round-trip test for ChaCha20!"
        password = "SecurePassword789!"
        
        # Encrypt
        encrypt_response = requests.post(f"{API_URL}/encrypt/text", json={
            "plaintext": plaintext,
            "password": password,
            "algorithm": "chacha20-poly1305"
        })
        assert encrypt_response.status_code == 200
        ciphertext = encrypt_response.json()["ciphertext"]
        
        # Decrypt
        decrypt_response = requests.post(f"{API_URL}/decrypt/text", json={
            "ciphertext": ciphertext,
            "password": password
        })
        assert decrypt_response.status_code == 200
        data = decrypt_response.json()
        
        assert data["plaintext"] == plaintext
        assert data["algorithm"] == "chacha20-poly1305"
        
        print(f"✓ ChaCha20-Poly1305 round-trip: '{plaintext}' → encrypted → '{data['plaintext']}'")
    
    def test_decrypt_text_wrong_password_returns_400(self):
        """POST /api/decrypt/text with WRONG password returns 400 with clear error"""
        # First encrypt with correct password
        encrypt_response = requests.post(f"{API_URL}/encrypt/text", json={
            "plaintext": "Secret message",
            "password": "CorrectPassword",
            "algorithm": "aes-256-gcm"
        })
        assert encrypt_response.status_code == 200
        ciphertext = encrypt_response.json()["ciphertext"]
        
        # Try to decrypt with wrong password
        decrypt_response = requests.post(f"{API_URL}/decrypt/text", json={
            "ciphertext": ciphertext,
            "password": "WrongPassword"
        })
        assert decrypt_response.status_code == 400
        data = decrypt_response.json()
        assert "detail" in data
        assert "wrong password" in data["detail"].lower() or "decryption failed" in data["detail"].lower()
        
        print(f"✓ Wrong password error: {data['detail']}")
    
    def test_decrypt_text_malformed_base64_returns_400(self):
        """POST /api/decrypt/text with malformed base64 returns 400"""
        decrypt_response = requests.post(f"{API_URL}/decrypt/text", json={
            "ciphertext": "not-valid-base64!!!@@@",
            "password": "AnyPassword"
        })
        assert decrypt_response.status_code == 400
        data = decrypt_response.json()
        assert "detail" in data
        
        print(f"✓ Malformed base64 error: {data['detail']}")


class TestFileEncryption:
    """File encryption/decryption tests"""
    
    def test_encrypt_file_returns_xenon_binary(self):
        """POST /api/encrypt/file (multipart) returns .xenon binary with correct headers"""
        # Create a temp file
        with tempfile.NamedTemporaryFile(mode='w', suffix='.txt', delete=False) as f:
            f.write("This is test file content for encryption!")
            temp_path = f.name
        
        try:
            with open(temp_path, 'rb') as f:
                files = {'file': ('test.txt', f, 'text/plain')}
                data = {'password': 'FilePassword123!', 'algorithm': 'aes-256-gcm'}
                response = requests.post(f"{API_URL}/encrypt/file", files=files, data=data)
            
            assert response.status_code == 200
            
            # Check headers
            assert 'Content-Disposition' in response.headers
            assert '.xenon' in response.headers['Content-Disposition']
            assert 'X-Xenon-Algorithm' in response.headers
            
            # Check content starts with XENON1 magic
            assert response.content[:6] == b"XENON1"
            
            print(f"✓ File encrypt: {len(response.content)} bytes, headers={dict(response.headers)}")
            return response.content
        finally:
            os.unlink(temp_path)
    
    def test_decrypt_file_roundtrip(self):
        """POST /api/decrypt/file round-trips a previously encrypted file"""
        original_content = b"Original file content for round-trip test!"
        password = "FileRoundTrip123!"
        
        # Create and encrypt a temp file
        with tempfile.NamedTemporaryFile(mode='wb', suffix='.txt', delete=False) as f:
            f.write(original_content)
            temp_path = f.name
        
        try:
            # Encrypt
            with open(temp_path, 'rb') as f:
                files = {'file': ('test.txt', f, 'text/plain')}
                data = {'password': password, 'algorithm': 'aes-256-gcm'}
                encrypt_response = requests.post(f"{API_URL}/encrypt/file", files=files, data=data)
            
            assert encrypt_response.status_code == 200
            encrypted_content = encrypt_response.content
            
            # Decrypt
            files = {'file': ('test.txt.xenon', encrypted_content, 'application/octet-stream')}
            data = {'password': password}
            decrypt_response = requests.post(f"{API_URL}/decrypt/file", files=files, data=data)
            
            assert decrypt_response.status_code == 200
            assert decrypt_response.content == original_content
            
            print(f"✓ File round-trip: {len(original_content)} bytes → encrypted → {len(decrypt_response.content)} bytes")
        finally:
            os.unlink(temp_path)
    
    def test_decrypt_file_wrong_password_returns_400(self):
        """POST /api/decrypt/file with wrong password returns 400"""
        # Create and encrypt a temp file
        with tempfile.NamedTemporaryFile(mode='wb', suffix='.txt', delete=False) as f:
            f.write(b"Secret file content")
            temp_path = f.name
        
        try:
            # Encrypt with correct password
            with open(temp_path, 'rb') as f:
                files = {'file': ('test.txt', f, 'text/plain')}
                data = {'password': 'CorrectPassword', 'algorithm': 'aes-256-gcm'}
                encrypt_response = requests.post(f"{API_URL}/encrypt/file", files=files, data=data)
            
            assert encrypt_response.status_code == 200
            encrypted_content = encrypt_response.content
            
            # Try to decrypt with wrong password
            files = {'file': ('test.txt.xenon', encrypted_content, 'application/octet-stream')}
            data = {'password': 'WrongPassword'}
            decrypt_response = requests.post(f"{API_URL}/decrypt/file", files=files, data=data)
            
            assert decrypt_response.status_code == 400
            error_data = decrypt_response.json()
            assert "detail" in error_data
            
            print(f"✓ File wrong password error: {error_data['detail']}")
        finally:
            os.unlink(temp_path)


class TestRSAKeyGeneration:
    """RSA key generation and encryption tests"""
    
    def test_generate_rsa_keys(self):
        """POST /api/keys/generate returns public_key_pem, private_key_pem, fingerprint, key_size=2048"""
        response = requests.post(f"{API_URL}/keys/generate")
        assert response.status_code == 200
        data = response.json()
        
        assert "public_key_pem" in data
        assert "private_key_pem" in data
        assert "fingerprint" in data
        assert data["key_size"] == 2048
        
        # Verify PEM format
        assert "-----BEGIN PUBLIC KEY-----" in data["public_key_pem"]
        assert "-----END PUBLIC KEY-----" in data["public_key_pem"]
        assert "-----BEGIN PRIVATE KEY-----" in data["private_key_pem"]
        assert "-----END PRIVATE KEY-----" in data["private_key_pem"]
        
        # Verify fingerprint format (XX:XX:XX...)
        assert ":" in data["fingerprint"]
        
        print(f"✓ RSA key generation: key_size={data['key_size']}, fingerprint={data['fingerprint']}")
        return data
    
    def test_rsa_encrypt_short_text(self):
        """POST /api/encrypt/rsa with generated public key works for short text (<190 bytes)"""
        # Generate keys first
        keys_response = requests.post(f"{API_URL}/keys/generate")
        assert keys_response.status_code == 200
        keys = keys_response.json()
        
        # Encrypt short text
        plaintext = "Short RSA message"
        encrypt_response = requests.post(f"{API_URL}/encrypt/rsa", json={
            "plaintext": plaintext,
            "public_key_pem": keys["public_key_pem"]
        })
        assert encrypt_response.status_code == 200
        data = encrypt_response.json()
        
        assert "ciphertext" in data
        # Verify it's valid base64
        decoded = base64.b64decode(data["ciphertext"])
        assert len(decoded) == 256  # RSA-2048 produces 256-byte ciphertext
        
        print(f"✓ RSA encrypt short text: {len(plaintext)} bytes → {len(data['ciphertext'])} chars base64")
        return keys, data["ciphertext"]
    
    def test_rsa_encrypt_oversized_payload_returns_400(self):
        """POST /api/encrypt/rsa with payload > 190 bytes returns 400"""
        # Generate keys first
        keys_response = requests.post(f"{API_URL}/keys/generate")
        assert keys_response.status_code == 200
        keys = keys_response.json()
        
        # Try to encrypt oversized text (>190 bytes)
        oversized_plaintext = "A" * 200
        encrypt_response = requests.post(f"{API_URL}/encrypt/rsa", json={
            "plaintext": oversized_plaintext,
            "public_key_pem": keys["public_key_pem"]
        })
        assert encrypt_response.status_code == 400
        data = encrypt_response.json()
        assert "detail" in data
        assert "190" in data["detail"] or "max" in data["detail"].lower()
        
        print(f"✓ RSA oversized payload error: {data['detail']}")
    
    def test_rsa_decrypt_roundtrip(self):
        """POST /api/decrypt/rsa with matching private key round-trips plaintext"""
        # Generate keys
        keys_response = requests.post(f"{API_URL}/keys/generate")
        assert keys_response.status_code == 200
        keys = keys_response.json()
        
        # Encrypt
        plaintext = "RSA round-trip test message!"
        encrypt_response = requests.post(f"{API_URL}/encrypt/rsa", json={
            "plaintext": plaintext,
            "public_key_pem": keys["public_key_pem"]
        })
        assert encrypt_response.status_code == 200
        ciphertext = encrypt_response.json()["ciphertext"]
        
        # Decrypt
        decrypt_response = requests.post(f"{API_URL}/decrypt/rsa", json={
            "ciphertext": ciphertext,
            "private_key_pem": keys["private_key_pem"]
        })
        assert decrypt_response.status_code == 200
        data = decrypt_response.json()
        
        assert data["plaintext"] == plaintext
        
        print(f"✓ RSA round-trip: '{plaintext}' → encrypted → '{data['plaintext']}'")
    
    def test_rsa_decrypt_invalid_private_key_returns_400(self):
        """POST /api/decrypt/rsa with invalid private key returns 400"""
        # Generate two different keypairs
        keys1_response = requests.post(f"{API_URL}/keys/generate")
        keys2_response = requests.post(f"{API_URL}/keys/generate")
        assert keys1_response.status_code == 200
        assert keys2_response.status_code == 200
        
        keys1 = keys1_response.json()
        keys2 = keys2_response.json()
        
        # Encrypt with keys1's public key
        plaintext = "Test message"
        encrypt_response = requests.post(f"{API_URL}/encrypt/rsa", json={
            "plaintext": plaintext,
            "public_key_pem": keys1["public_key_pem"]
        })
        assert encrypt_response.status_code == 200
        ciphertext = encrypt_response.json()["ciphertext"]
        
        # Try to decrypt with keys2's private key (wrong key)
        decrypt_response = requests.post(f"{API_URL}/decrypt/rsa", json={
            "ciphertext": ciphertext,
            "private_key_pem": keys2["private_key_pem"]
        })
        assert decrypt_response.status_code == 400
        data = decrypt_response.json()
        assert "detail" in data
        
        print(f"✓ RSA wrong key error: {data['detail']}")


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
