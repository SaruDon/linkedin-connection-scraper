const mongoose = require('mongoose');
const config = require('./config.json');

async function connectDB() {
  try {
    await mongoose.connect(config.mongoConnectionString);
    console.log('MongoDB Connected');
  } catch (err) {
    console.error('MongoDB Connection Error:', err);
    process.exit(1);
  }
}

const employeeSchema = new mongoose.Schema({
  companyName: { type: String, required: true },
  companyLinkedInUrl: { type: String }, // User requested to add company linkedin profile
  name: { type: String, required: true },
  designation: { type: String },
  linkedInUrl: { type: String, unique: true },
  skills: { type: [String], default: [] },
  about: { type: String },
  emails: { type: [String], default: [] }, // Array as requested

  // Status flags for tracking
  status: { type: String, default: 'discovered' }, // e.g., discovered, applied, in process of finding email
  outreached: { type: Boolean, default: false },
  connectionSent: { type: Boolean, default: false }, // true after LinkedIn connection request sent
  coldEmailStatus: { type: String, default: 'pending' }, // e.g., pending, true/false, sent

  dateApplied: { type: Date },
  scrapedAt: { type: Date, default: Date.now }
});

const Employee = mongoose.model('Employee', employeeSchema);

const applicationSchema = new mongoose.Schema({
  company: { type: String, required: true },
  title: { type: String },
  link: { type: String },
  description: { type: String },
  location: { type: String },
  employee: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: [] }],
  status: { type: String, default: 'discovered' }
}, { collection: 'application' });

const Application = mongoose.model('Application', applicationSchema);

module.exports = {
  connectDB,
  Employee,
  Application
};
