import easyocr
import cv2
import numpy as np

# Initialize the EasyOCR reader once to keep it in memory
reader = easyocr.Reader(['en'], gpu=False) # Set gpu=True if CUDA is available

def extract_license_plate(image: np.ndarray) -> str:
    """
    Extracts text from a cropped image of a license plate using EasyOCR.
    """
    try:
        results = reader.readtext(image)
        # Combine all detected text strings
        text = " ".join([res[1] for res in results])
        # simple cleaning
        cleaned_text = "".join(filter(str.isalnum, text)).upper()
        return cleaned_text
    except Exception as e:
        print(f"Error reading license plate: {e}")
        return ""
