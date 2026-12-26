import os, json
from fastapi.testclient import TestClient

# use sqlite for local sandbox tests
os.environ.setdefault("DATABASE_URL", "sqlite:///./test.db")
os.environ.setdefault("SECRET_KEY", "test-secret-key-1234567890abcd")
os.environ.setdefault("ADMIN_BOOTSTRAP_PASSWORD", "Admin123!ChangeMe")
os.environ.setdefault("ADMIN_BOOTSTRAP_EMAIL", "admin@localhost.test")
os.environ.setdefault("CORS_ORIGINS", "http://localhost")
os.environ.setdefault("PUBLIC_BASE_URL", "http://localhost")

from app.main import app  # noqa
from app.db import Base, engine, SessionLocal
from app import models
from app.security import hash_password

Base.metadata.drop_all(bind=engine)
Base.metadata.create_all(bind=engine)
db = SessionLocal()
db.add(models.User(email='admin@localhost.test', password_hash=hash_password('Admin123!ChangeMe'), role='admin', is_active=True))
db.commit(); db.close()

client = TestClient(app)


def login(email, password, totp=None):
    r = client.post('/api/v1/auth/login', json={'email':email,'password':password,'totp_code':totp})
    assert r.status_code == 200, r.text
    return r


def test_signup_login_and_merchant_scope():
    # merchant A
    r = client.post('/api/v1/auth/signup', json={'email':'a@shop.test','password':'Password123!','merchant_name':'Store A'})
    assert r.status_code == 200
    # merchant B
    r = client.post('/api/v1/auth/signup', json={'email':'b@shop.test','password':'Password123!','merchant_name':'Store B'})
    assert r.status_code == 200

    # admin approves A and B
    login('admin@localhost.test','Admin123!ChangeMe')
    merchants = client.get('/api/v1/admin/merchants').json()
    for m in merchants:
        client.post(f"/api/v1/admin/merchants/{m['id']}/approve")
    # create branches as merchant A
    login('a@shop.test','Password123!')
    ra = client.post('/api/v1/merchant/branches', json={'name':'A Main','emirate':'Sharjah'})
    assert ra.status_code==200
    branch_a = ra.json()['id']
    # upload sample as A
    with open('../../docs/sop/sample_uae_supermarket_pos.csv','rb') as f:
        files={'file':('sample_uae_supermarket_pos.csv', f, 'text/csv')}
        data={'branch_id':branch_a,'vertical':'SUPERMARKET','id_type':'EAN_UPC','column_map_json':json.dumps({
            'universal_id':'POS_BARCODE','item_name_en':'ITEM_DESC_EN','item_name_ar':'ITEM_DESC_AR','brand':'BRAND_NAME','regular_price_aed':'SELLING_PRICE_AED','promo_price_aed':'OFFER_PRICE'})}
        pub = client.post('/api/v1/ingestion/publish', data=data, files=files)
    assert pub.status_code==200, pub.text
    body = pub.json()
    assert body['items_published'] == 10

    # merchant B creates branch and cannot see A runs/data by ownership (runs are scoped)
    login('b@shop.test','Password123!')
    rb = client.post('/api/v1/merchant/branches', json={'name':'B Main','emirate':'Sharjah'})
    assert rb.status_code==200
    runs = client.get('/api/v1/merchant/runs').json()
    assert runs == []

    # B upload different file to same Emirate should not overwrite A
    branch_b = rb.json()['id']
    with open('../../docs/sop/competitor_B_supermarket_pos.csv','rb') as f:
        files={'file':('competitor_B_supermarket_pos.csv', f, 'text/csv')}
        data={'branch_id':branch_b,'vertical':'SUPERMARKET','id_type':'EAN_UPC','column_map_json':json.dumps({
            'universal_id':'Barcode_GTIN','item_name_en':'Product_Name','item_name_ar':'Arabic_Title','brand':'Brand','regular_price_aed':'Normal_Price','promo_price_aed':'Discount_Price'})}
        pubb = client.post('/api/v1/ingestion/publish', data=data, files=files)
    assert pubb.status_code==200, pubb.text
    assert pubb.json()['items_published'] == 10

    # search shows both stores' offers for same barcode (separate)
    r = client.get('/api/v1/search', params={'barcode':'6291003011234','emirate':'Sharjah'})
    assert r.status_code==200
    res = r.json()['results']
    merchants_names = sorted({x['merchant_name'] for x in res})
    assert merchants_names == ['Store A','Store B']


def test_reupload_noop():
    login('a@shop.test','Password123!')
    branches = client.get('/api/v1/merchant/branches').json()
    branch_a = branches[0]['id']
    with open('../../docs/sop/sample_uae_supermarket_pos.csv','rb') as f:
        files={'file':('sample_uae_supermarket_pos.csv', f, 'text/csv')}
        data={'branch_id':branch_a,'vertical':'SUPERMARKET','id_type':'EAN_UPC','column_map_json':json.dumps({
            'universal_id':'POS_BARCODE','item_name_en':'ITEM_DESC_EN','item_name_ar':'ITEM_DESC_AR','brand':'BRAND_NAME','regular_price_aed':'SELLING_PRICE_AED','promo_price_aed':'OFFER_PRICE'})}
        pub = client.post('/api/v1/ingestion/publish', data=data, files=files)
    assert pub.status_code==200
    assert pub.json()['noop'] is True
