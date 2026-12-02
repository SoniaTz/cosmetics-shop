require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const nodemailer = require('nodemailer');
const { v4: uuidv4 } = require('uuid');
const { initializeDatabase, getDatabase } = require('./database/db');
const multer = require('multer');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

let db;

// Middleware
app.use(cors());
app.use(bodyParser.json({ limit: '50mb' }));
app.use(bodyParser.urlencoded({ limit: '50mb', extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// Language files route
app.get('/lang/:lang', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'lang', `${req.params.lang}.json`));
});

// Multer storage configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, 'public/images'));
  },
  filename: (req, file, cb) => {
    cb(null, Date.now() + '-' + file.originalname);
  }
});
const upload = multer({ storage });

// Email configuration
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: process.env.SMTP_PORT,
  secure: true,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS
  }
});

// Authentication middleware
function requireAuth(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth || auth !== `Bearer ${Buffer.from(process.env.ADMIN_USERNAME + ':' + process.env.ADMIN_PASSWORD).toString('base64')}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

// Initialize database and start server
initializeDatabase().then((database) => {
  db = database;
  
  // Migration: Add user_id column to reviews if it doesn't exist
  db.run('ALTER TABLE reviews ADD COLUMN user_id INTEGER REFERENCES users(id)', (err) => {
    if (err && !err.message.includes('duplicate column name')) {
      console.error('Error adding user_id column:', err);
    } else {
      console.log('Reviews table migration complete');
    }
  });
  
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}).catch((err) => {
  console.error('Failed to initialize database:', err);
  process.exit(1);
});

// ==================== ADMIN LOGIN ====================
app.post('/api/admin/login', (req, res) => {
  const { username, password } = req.body;
  
  if (username === process.env.ADMIN_USERNAME && password === process.env.ADMIN_PASSWORD) {
    const token = Buffer.from(username + ':' + password).toString('base64');
    res.json({ success: true, token });
  } else {
    res.status(401).json({ error: 'Invalid credentials' });
  }
});

// ==================== USER LOGIN/REGISTRATION ====================
app.post('/api/user/register', (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  const hashedPassword = Buffer.from(password).toString('base64');
  
  db.run(
    'INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)',
    [name, email, hashedPassword],
    (err) => {
      if (err) {
        if (err.message.includes('UNIQUE')) {
          return res.status(400).json({ error: 'Email already registered' });
        }
        return res.status(500).json({ error: err.message });
      }
      res.json({ success: true, message: 'User registered successfully' });
    }
  );
});

app.post('/api/user/login', (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Missing email or password' });
  }

  const hashedPassword = Buffer.from(password).toString('base64');

  db.get(
    'SELECT id, name, email FROM users WHERE email = ? AND password_hash = ?',
    [email, hashedPassword],
    (err, user) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      
      if (!user) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      const token = Buffer.from(email + ':' + password).toString('base64');
      res.json({ success: true, token, user: { id: user.id, name: user.name, email: user.email } });
    }
  );
});

// GET user by email (for review ownership check)
app.post('/api/user/by-email', (req, res) => {
  const { email } = req.body;
  
  if (!email) {
    return res.status(400).json({ error: 'Email is required' });
  }
  
  db.get('SELECT id, name, email, address, city, postal_code, country, phone, first_name, last_name, created_at FROM users WHERE email = ?', [email], (err, user) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    res.json(user);
  });
});

// DELETE user account
app.post('/api/user/delete', (req, res) => {
  const { email } = req.body;
  
  if (!email) {
    return res.status(400).json({ error: 'Email is required' });
  }
  
  // Delete user's reviews first
  db.run('DELETE FROM reviews WHERE user_id IN (SELECT id FROM users WHERE email = ?)', [email], (err) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    
    // Delete the user
    db.run('DELETE FROM users WHERE email = ?', [email], function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      
      res.json({ success: true, message: 'User deleted successfully' });
    });
  });
});

// UPDATE user profile
app.post('/api/user/update', (req, res) => {
  const { email, name, password, address, city, postal_code, country, phone, first_name, last_name } = req.body;
  
  if (!email) {
    return res.status(400).json({ error: 'Email is required' });
  }
  
  let sql = 'UPDATE users SET ';
  let params = [];
  let updates = [];
  
  if (name !== undefined) {
    updates.push('name = ?');
    params.push(name);
  }
  
  if (password) {
    updates.push('password = ?');
    params.push(password);
  }
  
  if (address !== undefined) {
    updates.push('address = ?');
    params.push(address);
  }
  
  if (city !== undefined) {
    updates.push('city = ?');
    params.push(city);
  }
  
  if (postal_code !== undefined) {
    updates.push('postal_code = ?');
    params.push(postal_code);
  }
  
  if (country !== undefined) {
    updates.push('country = ?');
    params.push(country);
  }
  
  if (phone !== undefined) {
    updates.push('phone = ?');
    params.push(phone);
  }
  
  if (first_name !== undefined) {
    updates.push('first_name = ?');
    params.push(first_name);
  }
  
  if (last_name !== undefined) {
    updates.push('last_name = ?');
    params.push(last_name);
  }
  
  if (updates.length === 0) {
    return res.status(400).json({ error: 'No fields to update' });
  }
  
  sql += updates.join(', ') + ' WHERE email = ?';
  params.push(email);
  
  db.run(sql, params, function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    
    res.json({ success: true, message: 'Profile updated successfully' });
  });
});

// GET user orders
app.post('/api/orders/user', (req, res) => {
  const { email } = req.body;
  const authHeader = req.headers.authorization;
  
  if (!authHeader) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  
  db.get('SELECT id FROM users WHERE email = ?', [email], (err, user) => {
    if (err || !user) {
      return res.status(404).json({ error: 'User not found' });
    }
    
    db.all('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC', [user.id], (err, orders) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      
      // Get order items for each order
      const ordersWithItems = orders.map(order => {
        return new Promise((resolve) => {
          db.all('SELECT * FROM order_items WHERE order_id = ?', [order.id], (err, items) => {
            order.items = items || [];
            order.items_count = items ? items.length : 0;
            resolve(order);
          });
        });
      });
      
      Promise.all(ordersWithItems).then(finalOrders => {
        res.json(finalOrders);
      });
    });
  });
});

// ==================== PRODUCTS API ====================

// GET all products
app.get('/api/products', (req, res) => {
  const category = req.query.category;
  let query = 'SELECT * FROM products';
  const params = [];

  if (category) {
    query += ' WHERE category = ?';
    params.push(category);
  }

  db.all(query, params, (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// ==================== REVIEWS API ====================

// GET reviews for a product
app.get('/api/reviews/:productId', (req, res) => {
  const { productId } = req.params;
  db.all('SELECT id, product_id, user_id, user_name, rating, comment, created_at FROM reviews WHERE product_id = ? ORDER BY created_at DESC', [productId], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// GET average rating for a product
app.get('/api/reviews/:productId/average', (req, res) => {
  const { productId } = req.params;
  db.get('SELECT AVG(rating) as average, COUNT(*) as count FROM reviews WHERE product_id = ?', [productId], (err, row) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json({ average: row.average || 0, count: row.count || 0 });
  });
});

// DELETE a review (user can delete their own review)
app.delete('/api/reviews/user/:id', (req, res) => {
  const { id } = req.params;
  const authHeader = req.headers.authorization;
  
  // Decode the user token to get user_id
  if (!authHeader) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  
  try {
    const token = authHeader.replace('Bearer ', '');
    const decoded = Buffer.from(token, 'base64').toString();
    const email = decoded.split(':')[0];
    
    // Get user by email
    db.get('SELECT id FROM users WHERE email = ?', [email], (err, user) => {
      if (err || !user) {
        return res.status(401).json({ error: 'Invalid token' });
      }
      
      // Check if the review belongs to this user
      db.get('SELECT user_id FROM reviews WHERE id = ?', [id], (err, review) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        
        if (!review) {
          return res.status(404).json({ error: 'Review not found' });
        }
        
        // Allow delete if user owns the review or is admin
        if (review.user_id !== user.id) {
          return res.status(403).json({ error: 'You can only delete your own reviews' });
        }
        
        // Delete the review
        db.run('DELETE FROM reviews WHERE id = ?', [id], function(err) {
          if (err) {
            return res.status(500).json({ error: err.message });
          }
          res.json({ success: true, message: 'Review deleted' });
        });
      });
    });
  } catch (e) {
    return res.status(401).json({ error: 'Invalid token' });
  }
});

// POST add a review
app.post('/api/reviews', (req, res) => {
  const { product_id, user_name, rating, comment, user_id } = req.body;
  
  if (!product_id || !rating) {
    return res.status(400).json({ error: 'Missing required fields' });
  }
  
  if (rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Rating must be between 1 and 5' });
  }
  
  // If no user is logged in, use "Anonymous" as default name
  const finalUserName = user_id ? (user_name || 'Anonymous') : 'Anonymous';
  
  // If user_id is provided, include it in the insert
  if (user_id) {
    const query = 'INSERT INTO reviews (product_id, user_id, user_name, rating, comment) VALUES (?, ?, ?, ?, ?)';
    db.run(query, [product_id, user_id, finalUserName, rating, comment || ''], function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json({ id: this.lastID, success: true });
    });
  } else {
    const query = 'INSERT INTO reviews (product_id, user_name, rating, comment) VALUES (?, ?, ?, ?)';
    db.run(query, [product_id, finalUserName, rating, comment || ''], function(err) {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json({ id: this.lastID, success: true });
    });
  }
});

// DELETE a review - no auth required for testing
app.delete('/api/reviews/:id', (req, res) => {
  const { id } = req.params;
  db.run('DELETE FROM reviews WHERE id = ?', [id], function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json({ success: true, message: 'Review deleted' });
  });
});

// GET all reviews (for admin) - no auth required for testing
app.get('/api/admin/reviews', (req, res) => {
  db.all(`SELECT r.*, p.name_en, p.name_el 
          FROM reviews r 
          LEFT JOIN products p ON r.product_id = p.id 
          ORDER BY r.created_at DESC`, [], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows);
  });
});

// GET single product
app.get('/api/product/:id', (req, res) => {
  const { id } = req.params;
  db.get('SELECT * FROM products WHERE id = ?', [id], (err, row) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    if (!row) {
      return res.status(404).json({ error: 'Product not found' });
    }
    // Get additional images
    db.all('SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order', [id], (err, images) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      row.images = images || [];
      res.json(row);
    });
  });
});

// GET product images
app.get('/api/product/:id/images', (req, res) => {
  const { id } = req.params;
  db.all('SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order', [id], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(rows || []);
  });
});

// POST add product image
app.post('/api/product/:id/images', requireAuth, upload.single('image'), (req, res) => {
  const { id } = req.params;
  if (!req.file) {
    return res.status(400).json({ error: 'No image provided' });
  }
  
  // Get max sort_order
  db.get('SELECT MAX(sort_order) as max_order FROM product_images WHERE product_id = ?', [id], (err, result) => {
    const sortOrder = (result && result.max_order !== null) ? result.max_order + 1 : 0;
    
    db.run('INSERT INTO product_images (product_id, image_path, sort_order) VALUES (?, ?, ?)', 
      [id, req.file.filename, sortOrder], function(err) {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        res.json({ id: this.lastID, success: true });
      });
  });
});

// DELETE product image
app.delete('/api/product/:id/images/:imageId', requireAuth, (req, res) => {
  const { id, imageId } = req.params;
  
  db.run('DELETE FROM product_images WHERE id = ? AND product_id = ?', [imageId, id], function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json({ success: true });
  });
});

// POST create product
app.post('/api/products', requireAuth, upload.single('image'), (req, res) => {
  const { name_en, name_el, short_description_en, short_description_el, description_en, description_el, brand, category, price, stock, ingredients_en, ingredients_el, skin_type, featured, new_arrival } = req.body;
  const image = req.file ? req.file.filename : 'default.jpg';
  const isFeatured = featured === 'on' || featured === '1' || featured === true ? 1 : 0;
  const isNewArrival = new_arrival === 'on' || new_arrival === '1' || new_arrival === true ? 1 : 0;

  const query = `INSERT INTO products (name_en, name_el, short_description_en, short_description_el, description_en, description_el, brand, category, price, stock, ingredients_en, ingredients_el, skin_type, image, featured, new_arrival)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

  db.run(query, [name_en, name_el, short_description_en, short_description_el, description_en, description_el, brand, category, price, stock, ingredients_en, ingredients_el, skin_type, image, isFeatured, isNewArrival], function(err) {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json({ id: this.lastID, success: true });
  });
});

// PUT update product
app.put('/api/products/:id', requireAuth, upload.single('image'), (req, res) => {
  const { id } = req.params;
  const { name_en, name_el, short_description_en, short_description_el, description_en, description_el, brand, category, price, stock, ingredients_en, ingredients_el, skin_type, featured, new_arrival } = req.body;

  db.get('SELECT * FROM products WHERE id = ?', [id], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'Product not found' });

    let image = row.image;
    if (req.file) {
      if (row.image && row.image !== 'default.jpg') {
        try {
          fs.unlinkSync(path.join(__dirname, 'public/images', row.image));
        } catch (e) {}
      }
      image = req.file.filename;
    }

    const isFeatured = featured === 'on' || featured === '1' || featured === true ? 1 : 0;
    const isNewArrival = new_arrival === 'on' || new_arrival === '1' || new_arrival === true ? 1 : 0;

    const query = `UPDATE products SET name_en = ?, name_el = ?, short_description_en = ?, short_description_el = ?, description_en = ?, description_el = ?, 
                   brand = ?, category = ?, price = ?, stock = ?, ingredients_en = ?, ingredients_el = ?, skin_type = ?, image = ?, featured = ?, new_arrival = ? 
                   WHERE id = ?`;

    db.run(query, [name_en, name_el, short_description_en, short_description_el, description_en, description_el, brand, category, price, stock, ingredients_en, ingredients_el, skin_type, image, isFeatured, isNewArrival, id], (err) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json({ success: true });
    });
  });
});

// DELETE product
app.delete('/api/products/:id', requireAuth, (req, res) => {
  const { id } = req.params;
  
  db.get('SELECT image FROM products WHERE id = ?', [id], (err, row) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!row) return res.status(404).json({ error: 'Product not found' });

    if (row.image && row.image !== 'default.jpg') {
      try {
        fs.unlinkSync(path.join(__dirname, 'public/images', row.image));
      } catch (e) {}
    }

    db.run('DELETE FROM products WHERE id = ?', [id], (err) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      res.json({ success: true });
    });
  });
});

// ==================== COUPONS API ====================

app.get('/api/coupons', requireAuth, (req, res) => {
  db.all('SELECT * FROM coupons', (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/coupons', requireAuth, (req, res) => {
  const { code, discount_type, discount_value, expiration_date, max_uses } = req.body;
  
  const query = `INSERT INTO coupons (code, discount_type, discount_value, expiration_date, max_uses)
                 VALUES (?, ?, ?, ?, ?)`;
  
  db.run(query, [code.toUpperCase(), discount_type, discount_value, expiration_date, max_uses], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ id: this.lastID, success: true });
  });
});

app.delete('/api/coupons/:id', requireAuth, (req, res) => {
  db.run('DELETE FROM coupons WHERE id = ?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

app.post('/api/validate-coupon', (req, res) => {
  const { code } = req.body;
  
  db.get('SELECT * FROM coupons WHERE code = ?', [code.toUpperCase()], (err, coupon) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!coupon) return res.status(404).json({ error: 'Invalid coupon' });

    const today = new Date().toISOString().split('T')[0];
    if (coupon.expiration_date && coupon.expiration_date < today) {
      return res.status(400).json({ error: 'Coupon expired' });
    }

    if (coupon.max_uses && coupon.uses >= coupon.max_uses) {
      return res.status(400).json({ error: 'Coupon max uses reached' });
    }

    res.json({ success: true, coupon });
  });
});

// ==================== SHIPPING API ====================

app.get('/api/shipping-methods', (req, res) => {
  db.all('SELECT * FROM shipping_methods', (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/shipping-methods', requireAuth, (req, res) => {
  const { name, price, estimated_days } = req.body;
  
  db.run('INSERT INTO shipping_methods (name, price, estimated_days) VALUES (?, ?, ?)',
    [name, price, estimated_days], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ id: this.lastID, success: true });
  });
});

app.delete('/api/shipping-methods/:id', requireAuth, (req, res) => {
  db.run('DELETE FROM shipping_methods WHERE id = ?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

// ==================== ORDERS API ====================

app.get('/api/orders', requireAuth, (req, res) => {
  db.all('SELECT * FROM orders ORDER BY created_at DESC', (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.get('/api/orders/:id', (req, res) => {
  const { id } = req.params;
  db.get('SELECT * FROM orders WHERE id = ?', [id], (err, order) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    db.all('SELECT * FROM order_items WHERE order_id = ?', [id], (err, items) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ ...order, items });
    });
  });
});

// ==================== NEWSLETTER API ====================

app.post('/api/newsletter', (req, res) => {
  const { email } = req.body;
  
  db.run('INSERT OR IGNORE INTO newsletter_subscribers (email) VALUES (?)', [email], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ success: true });
  });
});

app.get('/api/newsletter-subscribers', requireAuth, (req, res) => {
  db.all('SELECT * FROM newsletter_subscribers', (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// Complaints API
app.get('/api/complaints', requireAuth, (req, res) => {
  db.all('SELECT * FROM complaints ORDER BY created_at DESC', (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.post('/api/complaints', (req, res) => {
  const { name, email, phone, orderNumber, subject, message } = req.body;
  
  if (!name || !email || !subject || !message) {
    return res.status(400).json({ error: 'All required fields must be filled' });
  }
  
  db.run(`INSERT INTO complaints (name, email, phone, order_number, subject, message) VALUES (?, ?, ?, ?, ?, ?)`,
    [name, email, phone || null, orderNumber || null, subject, message],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID, message: 'Complaint submitted successfully' });
    }
  );
});

app.patch('/api/complaints/:id', requireAuth, (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  
  db.run('UPDATE complaints SET status = ? WHERE id = ?', [status, id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ message: 'Complaint status updated' });
  });
});

// ==================== STRIPE CHECKOUT ====================

const dbGetAsync = (sql, params = []) => new Promise((resolve, reject) => {
  db.get(sql, params, (err, row) => err ? reject(err) : resolve(row));
});

const dbRunAsync = (sql, params = []) => new Promise((resolve, reject) => {
  db.run(sql, params, function(err) {
    if (err) reject(err);
    else resolve({ lastID: this.lastID, changes: this.changes });
  });
});

async function getCheckoutCoupon(code) {
  if (!code) return null;
  const coupon = await dbGetAsync('SELECT * FROM coupons WHERE code = ?', [String(code).trim().toUpperCase()]);
  if (!coupon) throw new Error('Invalid coupon');

  const today = new Date().toISOString().split('T')[0];
  if (coupon.expiration_date && coupon.expiration_date < today) {
    throw new Error('Coupon expired');
  }
  if (coupon.max_uses && coupon.uses >= coupon.max_uses) {
    throw new Error('Coupon max uses reached');
  }
  return coupon;
}

function getCheckoutBaseUrl(req) {
  const configuredUrl = process.env.DOMAIN || process.env.FIGMA_PUBLIC_URL;
  return (configuredUrl || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
}

app.post('/api/create-checkout-session', async (req, res) => {
  const { items, couponCode, shippingMethod, email, language } = req.body;

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'No items in cart' });
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'A valid email address is required' });
  }

  try {
    const shipping = await dbGetAsync('SELECT * FROM shipping_methods WHERE id = ?', [shippingMethod]);
    if (!shipping) return res.status(400).json({ error: 'Invalid shipping method' });

    const lineItems = [];
    const checkoutItems = [];
    let subtotalCents = 0;

    for (const item of items) {
      const productId = Number.parseInt(item.id, 10);
      const quantity = Number.parseInt(item.quantity, 10);
      if (!Number.isInteger(productId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
        return res.status(400).json({ error: 'Invalid cart item' });
      }

      const product = await dbGetAsync('SELECT * FROM products WHERE id = ?', [productId]);
      if (!product) return res.status(404).json({ error: 'Product not found' });
      if (Number(product.stock) < quantity) {
        return res.status(409).json({ error: `${product.name_en} does not have enough stock` });
      }

      const unitAmount = Math.round(Number(product.price) * 100);
      subtotalCents += unitAmount * quantity;
      checkoutItems.push([product.id, quantity, unitAmount]);
      lineItems.push({
        price_data: {
          currency: 'eur',
          product_data: { name: product.name_en },
          unit_amount: unitAmount
        },
        quantity
      });
    }

    const cartMetadata = JSON.stringify(checkoutItems);
    if (cartMetadata.length > 500) {
      return res.status(400).json({ error: 'Cart has too many distinct items for checkout' });
    }

    const coupon = await getCheckoutCoupon(couponCode);
    const discounts = [];
    if (coupon) {
      const couponParams = {
        duration: 'once',
        name: coupon.code,
        metadata: { source_coupon_id: String(coupon.id) }
      };

      if (coupon.discount_type === 'percentage') {
        const percentOff = Number(coupon.discount_value);
        if (!(percentOff > 0 && percentOff <= 100)) {
          return res.status(400).json({ error: 'Invalid percentage discount' });
        }
        couponParams.percent_off = percentOff;
      } else {
        const amountOff = Math.min(Math.round(Number(coupon.discount_value) * 100), subtotalCents);
        if (amountOff <= 0) return res.status(400).json({ error: 'Invalid fixed discount' });
        couponParams.amount_off = amountOff;
        couponParams.currency = 'eur';
      }

      const stripeCoupon = await stripe.coupons.create(couponParams);
      discounts.push({ coupon: stripeCoupon.id });
    }

    const baseUrl = getCheckoutBaseUrl(req);
    const localizedPrefix = language === 'el' ? '/el' : '';
    const estimatedDays = Math.max(1, Number.parseInt(shipping.estimated_days, 10) || 1);
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      customer_email: email,
      line_items: lineItems,
      shipping_options: [{
        shipping_rate_data: {
          type: 'fixed_amount',
          fixed_amount: {
            amount: Math.max(0, Math.round(Number(shipping.price) * 100)),
            currency: 'eur'
          },
          display_name: shipping.name,
          delivery_estimate: {
            minimum: { unit: 'business_day', value: estimatedDays },
            maximum: { unit: 'business_day', value: estimatedDays }
          }
        }
      }],
      ...(discounts.length ? { discounts } : {}),
      success_url: `${baseUrl}${localizedPrefix}/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}${localizedPrefix}/cancel`,
      metadata: {
        cart: cartMetadata,
        coupon_code: coupon ? coupon.code : '',
        shipping_method: String(shipping.id)
      }
    });

    res.json({ url: session.url });
  } catch (error) {
    const clientErrors = ['Invalid coupon', 'Coupon expired', 'Coupon max uses reached'];
    const status = clientErrors.includes(error.message) ? 400 : 500;
    if (status === 500) console.error('Stripe checkout error:', error);
    res.status(status).json({ error: status === 500 ? 'Unable to start secure checkout' : error.message });
  }
});

app.post('/api/process-payment', async (req, res) => {
  const { sessionId, firstName, lastName, address, city, postalCode, country, phone } = req.body;
  if (!sessionId) return res.status(400).json({ error: 'Missing checkout session' });

  try {
    const existingOrder = await dbGetAsync('SELECT id FROM orders WHERE payment_id = ?', [sessionId]);
    if (existingOrder) return res.json({ success: true, orderId: existingOrder.id });

    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.status !== 'complete' || !['paid', 'no_payment_required'].includes(session.payment_status)) {
      return res.status(402).json({ error: 'Payment has not been completed' });
    }
    if (session.currency !== 'eur' || !Number.isInteger(session.amount_total)) {
      return res.status(400).json({ error: 'Invalid payment session' });
    }

    let checkoutItems;
    try {
      checkoutItems = JSON.parse(session.metadata?.cart || '[]');
    } catch {
      return res.status(400).json({ error: 'Invalid checkout metadata' });
    }
    if (!Array.isArray(checkoutItems) || checkoutItems.length === 0) {
      return res.status(400).json({ error: 'Checkout items are missing' });
    }

    const orderItems = [];
    for (const checkoutItem of checkoutItems) {
      const [productId, quantity, unitAmount] = checkoutItem;
      const product = await dbGetAsync('SELECT id, name_en FROM products WHERE id = ?', [productId]);
      if (!product || !Number.isInteger(quantity) || quantity < 1 || !Number.isInteger(unitAmount)) {
        return res.status(400).json({ error: 'Invalid checkout item' });
      }
      orderItems.push({
        product_id: product.id,
        product_name: product.name_en,
        quantity,
        price: unitAmount / 100
      });
    }

    const email = session.customer_details?.email || session.customer_email;
    if (!email) return res.status(400).json({ error: 'Payment session has no customer email' });

    const shippingMethod = Number.parseInt(session.metadata?.shipping_method, 10);
    const couponCode = session.metadata?.coupon_code || '';
    const finalTotal = session.amount_total / 100;

    await dbRunAsync('BEGIN TRANSACTION');
    try {
      const orderQuery = `INSERT INTO orders (email, total, status, payment_id, first_name, last_name, address, city, postal_code, country, phone, shipping_method_id)
                          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
      const orderResult = await dbRunAsync(orderQuery, [
        email, finalTotal, 'completed', sessionId, firstName, lastName,
        address, city, postalCode, country, phone, shippingMethod
      ]);

      for (const item of orderItems) {
        await dbRunAsync(
          'INSERT INTO order_items (order_id, product_id, product_name, quantity, price) VALUES (?, ?, ?, ?, ?)',
          [orderResult.lastID, item.product_id, item.product_name, item.quantity, item.price]
        );
        await dbRunAsync('UPDATE products SET stock = MAX(stock - ?, 0) WHERE id = ?', [item.quantity, item.product_id]);
      }

      if (couponCode) {
        await dbRunAsync('UPDATE coupons SET uses = uses + 1 WHERE code = ?', [couponCode]);
      }
      await dbRunAsync('COMMIT');

      SendOrderConfirmationEmail(email, orderResult.lastID, finalTotal);
      res.json({ success: true, orderId: orderResult.lastID });
    } catch (error) {
      await dbRunAsync('ROLLBACK');
      throw error;
    }
  } catch (error) {
    if (error?.code === 'SQLITE_CONSTRAINT' && String(error.message).includes('orders.payment_id')) {
      const existingOrder = await dbGetAsync('SELECT id FROM orders WHERE payment_id = ?', [sessionId]);
      if (existingOrder) return res.json({ success: true, orderId: existingOrder.id });
    }
    console.error('Payment processing error:', error);
    res.status(500).json({ error: 'Unable to confirm payment' });
  }
});

// ==================== AI PRODUCT GENERATOR ====================

app.post('/api/admin/generate-products', requireAuth, (req, res) => {
  const brands = ['L\'Oreal', 'Estee Lauder', 'Clinique', 'Dior', 'Chanel', 'MAC', 'Maybelline', 'Shiseido'];
  const categories = ['Skincare', 'Makeup', 'Haircare', 'Fragrance', 'Bath & Body'];
  const skinTypes = ['Oily', 'Dry', 'Combination', 'Sensitive', 'Normal'];

  const productDescriptionsEn = [
    'Premium quality formula designed for long-lasting coverage',
    'Professional grade product with luxury ingredients',
    'Dermatologist tested for all skin types',
    'Advanced technology for visible results',
    'Cruelty-free and eco-friendly formula',
    'Hypoallergenic and gentle on sensitive skin',
    'Rich formula with natural extracts',
    'Lightweight texture that feels like silk',
    'Provides deep hydration for 24 hours',
    'Instant results with long-term benefits'
  ];

  const productDescriptionsEl = [
    'Η ανώτατη ποιότητα διατυπώθηκε για μακροχρόνια κάλυψη',
    'Επαγγελματικό προϊόν με πολυτελή συστατικά',
    'Δερματολογικά δοκιμάζεται για όλους τους τύπους δέρματος',
    'Προηγμένη τεχνολογία για ορατά αποτελέσματα',
    'Δεν περιέχει κρυέλτι και φιλικότητα προς το περιβάλλον',
    'Υποαλλεργικό και ήπιο για ευαίσθητο δέρμα',
    'Πλούσια φόρμουλα με φυσικά εκχυλίσματα',
    'Ελαφρώ υφή που αισθάνεται σαν μετάξι',
    'Παρέχει βαθιά ενυδάτωση για 24 ώρες',
    'Άμεσα αποτελέσματα με μακροπρόθεσμα οφέλη'
  ];

  const ingredients = [
    'Hyaluronic Acid, Vitamin C, Retinol, Green Tea Extract',
    'Collagen, Peptides, Niacinamide, Ceramides',
    'Retinol, Vitamin E, Squalane, Rose Hip Oil',
    'Salicylic Acid, Tea Tree Oil, Zinc, Charcoal',
    'Lactic Acid, Glycerin, Aloe Vera, Chamomile',
    'Vitamin A, Vitamin B5, Ferulic Acid, Tocopherol',
    'AHA/BHA Complex, Witch Hazel, Lavender Oil',
    'Jojoba Oil, Argan Oil, Rosemary Extract, Lavender'
  ];

  let productsGenerated = 0;

  for (let i = 0; i < 12; i++) {
    const name = `Premium ${brands[Math.floor(Math.random() * brands.length)]} ${categories[Math.floor(Math.random() * categories.length)]} Product ${i + 1}`;
    const nameEn = name;
    const nameEl = `Πρώτης ποιότητας ${name} Ελληνικά`;
    
    const descEn = productDescriptionsEn[Math.floor(Math.random() * productDescriptionsEn.length)];
    const descEl = productDescriptionsEl[Math.floor(Math.random() * productDescriptionsEl.length)];
    
    const price = (Math.random() * 150 + 20).toFixed(2);
    const stock = Math.floor(Math.random() * 100) + 10;
    const ingredient = ingredients[Math.floor(Math.random() * ingredients.length)];
    const skinType = skinTypes[Math.floor(Math.random() * skinTypes.length)];
    const brand = brands[Math.floor(Math.random() * brands.length)];
    const category = categories[Math.floor(Math.random() * categories.length)];
    const isFeatured = i < 3 ? 1 : 0; // First 3 products featured
    const isNewArrival = i >= 3 && i < 6 ? 1 : 0; // Next 3 products new arrival

    const query = `INSERT INTO products (name_en, name_el, description_en, description_el, brand, category, price, stock, ingredients, skin_type, image, featured, new_arrival)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    db.run(query, [nameEn, nameEl, descEn, descEl, brand, category, price, stock, ingredient, skinType, 'default.jpg', isFeatured, isNewArrival], (err) => {
      if (err) console.error('Error generating product:', err);
      productsGenerated++;

      if (productsGenerated === 12) {
        res.json({ success: true, message: '12 sample products generated' });
      }
    });
  }
});

// ==================== Serve HTML Pages ====================

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/products', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'products.html'));
});

app.get('/product/:id', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'product.html'));
});

app.get('/cart', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'cart.html'));
});

app.get('/wishlist', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'wishlist.html'));
});

app.get('/profile', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'profile.html'));
});

app.get('/checkout', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'checkout.html'));
});

app.get('/success', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'success.html'));
});

app.get('/cancel', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'cancel.html'));
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.get('/contact', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'contact.html'));
});

app.get('/about', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'about.html'));
});

// Greek versions
app.get('/el', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index-el.html'));
});

app.get('/el/products', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'products-el.html'));
});

app.get('/el/product/:id', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'product-el.html'));
});

app.get('/el/cart', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'cart-el.html'));
});

app.get('/el/wishlist', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'wishlist-el.html'));
});

app.get('/el/profile', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'profile-el.html'));
});

app.get('/el/checkout', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'checkout-el.html'));
});

app.get('/el/success', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'success-el.html'));
});

app.get('/el/cancel', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'cancel-el.html'));
});

app.get('/el/contact', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'contact-el.html'));
});

app.get('/el/about', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'about-el.html'));
});

app.get('/sitemap.xml', (req, res) => {
  res.type('application/xml');
  res.sendFile(path.join(__dirname, 'public', 'sitemap.xml'));
});

app.get('/robots.txt', (req, res) => {
  res.type('text/plain');
  res.sendFile(path.join(__dirname, 'public', 'robots.txt'));
});

// ==================== EMAIL FUNCTIONS ====================

function SendOrderConfirmationEmail(email, orderId, total) {
  const mailOptions = {
    from: process.env.SMTP_USER,
    to: email,
    subject: `Order Confirmation - #${orderId}`,
    html: `
      <h2>Thank you for your order!</h2>
      <p>Order Number: #${orderId}</p>
      <p>Total: €${total.toFixed(2)}</p>
      <p>Your order will be processed shortly.</p>
      <p>Best regards,<br>khiones beauty Team</p>
    `
  };

  transporter.sendMail(mailOptions, (err, info) => {
    if (err) console.error('Error sending email:', err);
    else console.log('Email sent:', info.response);
  });
}

// 404 handler
app.use((req, res) => {
  res.status(404).sendFile(path.join(__dirname, 'public', 'index.html'));
});
