from flask import Flask, render_template, jsonify, request
import requests
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
import logging
import re
import hashlib

# Configure logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

# In-memory cache for parsed releases
_cached_releases = None

def parse_release_notes():
    """Fetches and parses the BigQuery release notes RSS feed."""
    try:
        logger.info(f"Fetching release notes from {FEED_URL}...")
        response = requests.get(FEED_URL, timeout=15)
        response.raise_for_status()
        xml_content = response.content
        
        # Atom Namespace
        namespace = {'atom': 'http://www.w3.org/2005/Atom'}
        
        # Parse XML
        root = ET.fromstring(xml_content)
        
        parsed_items = []
        entries = root.findall('atom:entry', namespace)
        
        for entry_idx, entry in enumerate(entries):
            # Extract date
            date_title_el = entry.find('atom:title', namespace)
            date_str = date_title_el.text if date_title_el is not None else "Unknown Date"
            
            # Extract updated ISO timestamp
            updated_el = entry.find('atom:updated', namespace)
            updated_str = updated_el.text if updated_el is not None else ""
            
            # Extract link
            link_el = entry.find('atom:link', namespace)
            link = link_el.attrib.get('href', '') if link_el is not None else ""
            
            # Extract content HTML
            content_el = entry.find('atom:content', namespace)
            if content_el is None or not content_el.text:
                continue
                
            html_content = content_el.text
            soup = BeautifulSoup(html_content, 'html.parser')
            
            headings = soup.find_all('h3')
            
            if not headings:
                # Fallback if there are no H3 separators, take all content as General
                content_html = str(soup)
                # Generate a unique hash ID
                hash_id = hashlib.md5(f"{updated_str}-General-{entry_idx}".encode('utf-8')).hexdigest()[:12]
                parsed_items.append({
                    'id': f"item-{hash_id}",
                    'date': date_str,
                    'updated': updated_str,
                    'type': 'General',
                    'content': content_html,
                    'link': link
                })
            else:
                for h_idx, h3 in enumerate(headings):
                    category_name = h3.get_text().strip()
                    
                    # Gather all siblings after this h3 until the next h3
                    sibling_content_elements = []
                    sibling = h3.next_sibling
                    while sibling and sibling.name != 'h3':
                        # Convert bs4 element to string
                        sibling_content_elements.append(str(sibling))
                        sibling = sibling.next_sibling
                        
                    raw_html = "".join(sibling_content_elements).strip()
                    
                    # Clean up or format the HTML if needed
                    # We will serve the HTML as-is, but we can wrap it or ensure links open in new tab
                    cleaned_html = format_html_content(raw_html)
                    
                    # Generate a unique ID based on date, type, and index
                    hash_id = hashlib.md5(f"{updated_str}-{category_name}-{h_idx}".encode('utf-8')).hexdigest()[:12]
                    
                    parsed_items.append({
                        'id': f"item-{hash_id}",
                        'date': date_str,
                        'updated': updated_str,
                        'type': category_name,
                        'content': cleaned_html,
                        'link': link
                    })
                    
        logger.info(f"Successfully parsed {len(parsed_items)} release items.")
        return parsed_items
        
    except Exception as e:
        logger.error(f"Error parsing release notes: {e}", exc_info=True)
        raise e

def format_html_content(html_str):
    """Formats HTML content, ensuring all anchor links open in a new tab and have proper classes."""
    if not html_str:
        return ""
    soup = BeautifulSoup(html_str, 'html.parser')
    for a in soup.find_all('a'):
        a['target'] = '_blank'
        a['rel'] = 'noopener noreferrer'
        a['class'] = 'release-link'
    return str(soup)

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    global _cached_releases
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    
    if _cached_releases is None or force_refresh:
        try:
            _cached_releases = parse_release_notes()
        except Exception as e:
            if _cached_releases is not None:
                # Return cached data if request failed but cache exists
                logger.warning("Failed to fetch fresh feed, returning cached version.")
                return jsonify({
                    'status': 'warning',
                    'message': 'Failed to fetch fresh release notes. Showing cached version.',
                    'releases': _cached_releases
                })
            return jsonify({
                'status': 'error',
                'message': f'Failed to load release notes: {str(e)}',
                'releases': []
            }), 500
            
    return jsonify({
        'status': 'success',
        'releases': _cached_releases
    })

if __name__ == '__main__':
    app.run(debug=True, port=5000)
