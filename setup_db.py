import sys
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from dotenv import load_dotenv
load_dotenv()

from backend.app.db.session import SessionLocal
import backend.app.db.base
from backend.app.models.admin import User
from backend.app.core.security import get_password_hash
from backend.app.models.fine import FineConfig
from backend.app.models.vehicle_registry import VehicleRegistry

db = SessionLocal()

# Create Admin
admin_email = "admin@example.com"
admin_user = db.query(User).filter(User.email == admin_email).first()
if not admin_user:
    hashed_password = get_password_hash("admin123")
    new_admin = User(name="System Admin", email=admin_email, password_hash=hashed_password, role="police")
    db.add(new_admin)
    print("Created admin user: admin@example.com / admin123")

# Create default police
police_email = "police@example.com"
police = db.query(User).filter(User.email == police_email).first()
if not police:
    hashed_password = get_password_hash("police123")
    new_police = User(name="Traffic Police", email=police_email, password_hash=hashed_password, role="police")
    db.add(new_police)
    print("Created default police user: police@example.com / police123")

# Create default citizen (Car)
citizen_email = "car@gmail.com"
citizen = db.query(User).filter(User.email == citizen_email).first()
if not citizen:
    hashed_password = get_password_hash("car123")
    new_citizen = User(
        name="John Doe", email=citizen_email, password_hash=hashed_password,
        role="citizen", vehicle_type="Car", license_plate="MH12AB1234"
    )
    db.add(new_citizen)
    db.commit()
    db.refresh(new_citizen)
    print("Created default Car citizen user: car@gmail.com / car123")
else:
    # Patch legacy data: fix role and missing plate
    if citizen.role == "user":
        citizen.role = "citizen"
    if not citizen.license_plate:
        citizen.license_plate = "MH12AB1234"
    db.commit()

# Create default Bike citizen
bike_email = "bike@gmail.com"
bike_user = db.query(User).filter(User.email == bike_email).first()
if not bike_user:
    hashed_password = get_password_hash("bike123")
    new_bike_user = User(
        name="Jane Smith", email=bike_email, password_hash=hashed_password,
        role="citizen", vehicle_type="Bike", license_plate="MH14CD5678"
    )
    db.add(new_bike_user)
    db.commit()
    print("Created default Bike citizen user: bike@gmail.com / bike123")
else:
    if bike_user.role == "user":
        bike_user.role = "citizen"
    if not bike_user.license_plate:
        bike_user.license_plate = "MH14CD5678"
    db.commit()

# Set up fine configurations
default_fines = [
    {"type": "NO_HELMET", "amount": 1000.0},
    {"type": "SIGNAL_JUMP", "amount": 2000.0},
    {"type": "WRONG_WAY", "amount": 1500.0},
    {"type": "NO_SEATBELT", "amount": 500.0},
    {"type": "SPEEDING", "amount": 1000.0},
    {"type": "OVERLOAD", "amount": 2000.0},
]

for config in default_fines:
    existing = db.query(FineConfig).filter(FineConfig.violation_type == config["type"]).first()
    if not existing:
        new_config = FineConfig(violation_type=config["type"], fine_amount=config["amount"])
        db.add(new_config)
        print(f"Added fine config: {config['type']} = Rs. {config['amount']}")

# Seed VehicleRegistry with 20+ entries (Indian plate format)
vehicle_entries = [
    {"license_plate": "MH12AB1234", "owner_name": "John Doe", "phone": "9876543210", "address": "123 MG Road, Pune", "vehicle_type": "Car"},
    {"license_plate": "MH14CD5678", "owner_name": "Jane Smith", "phone": "9876543211", "address": "45 FC Road, Pune", "vehicle_type": "Bike"},
    {"license_plate": "MH01EF9012", "owner_name": "Rajesh Kumar", "phone": "9876543212", "address": "78 Baner Road, Pune", "vehicle_type": "Car"},
    {"license_plate": "MH02GH3456", "owner_name": "Priya Sharma", "phone": "9876543213", "address": "12 Koregaon Park, Pune", "vehicle_type": "Bike"},
    {"license_plate": "MH04IJ7890", "owner_name": "Amit Patel", "phone": "9876543214", "address": "56 Viman Nagar, Pune", "vehicle_type": "Car"},
    {"license_plate": "MH06KL2345", "owner_name": "Sunita Verma", "phone": "9876543215", "address": "89 Hadapsar, Pune", "vehicle_type": "Truck"},
    {"license_plate": "MH09MN6789", "owner_name": "Vikram Singh", "phone": "9876543216", "address": "34 Kothrud, Pune", "vehicle_type": "Car"},
    {"license_plate": "MH11OP0123", "owner_name": "Meena Joshi", "phone": "9876543217", "address": "67 Wakad, Pune", "vehicle_type": "Bike"},
    {"license_plate": "MH15QR4567", "owner_name": "Suresh Nair", "phone": "9876543218", "address": "90 Hinjewadi, Pune", "vehicle_type": "Car"},
    {"license_plate": "MH17ST8901", "owner_name": "Kavita Rao", "phone": "9876543219", "address": "23 Aundh, Pune", "vehicle_type": "Truck"},
    {"license_plate": "MH20UV2345", "owner_name": "Deepak Mehta", "phone": "9876543220", "address": "45 Pimpri, Pune", "vehicle_type": "Car"},
    {"license_plate": "MH23WX6789", "owner_name": "Anita Desai", "phone": "9876543221", "address": "78 Chinchwad, Pune", "vehicle_type": "Bike"},
    {"license_plate": "MH25YZ0123", "owner_name": "Ravi Kulkarni", "phone": "9876543222", "address": "12 Sinhagad Road, Pune", "vehicle_type": "Car"},
    {"license_plate": "MH31AA4567", "owner_name": "Pooja Iyer", "phone": "9876543223", "address": "56 Katraj, Pune", "vehicle_type": "Bike"},
    {"license_plate": "MH33BB8901", "owner_name": "Nitin Patil", "phone": "9876543224", "address": "89 Kondhwa, Pune", "vehicle_type": "Truck"},
    {"license_plate": "MH41CC2345", "owner_name": "Smita Bhosale", "phone": "9876543225", "address": "34 Wanowrie, Pune", "vehicle_type": "Car"},
    {"license_plate": "MH43DD6789", "owner_name": "Arun Gaikwad", "phone": "9876543226", "address": "67 Magarpatta, Pune", "vehicle_type": "Car"},
    {"license_plate": "MH46EE0123", "owner_name": "Rekha Shinde", "phone": "9876543227", "address": "90 Undri, Pune", "vehicle_type": "Bike"},
    {"license_plate": "MH48FF4567", "owner_name": "Sanjay Jadhav", "phone": "9876543228", "address": "23 Pisoli, Pune", "vehicle_type": "Truck"},
    {"license_plate": "MH49GG8901", "owner_name": "Lata Pawar", "phone": "9876543229", "address": "45 Ambegaon, Pune", "vehicle_type": "Car"},
    {"license_plate": "DL01HH2345", "owner_name": "Rahul Gupta", "phone": "9876543230", "address": "12 Connaught Place, Delhi", "vehicle_type": "Car"},
    {"license_plate": "KA05II6789", "owner_name": "Nandini Reddy", "phone": "9876543231", "address": "56 Indiranagar, Bangalore", "vehicle_type": "Bike"},
]

for entry in vehicle_entries:
    existing = db.query(VehicleRegistry).filter(VehicleRegistry.license_plate == entry["license_plate"]).first()
    if not existing:
        reg = VehicleRegistry(**entry)
        db.add(reg)
        print(f"Added vehicle registry: {entry['license_plate']} - {entry['owner_name']}")

db.commit()
db.close()
print("Database schema seeded successfully.")
