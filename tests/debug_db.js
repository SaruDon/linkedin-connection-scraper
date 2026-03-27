const mongoose = require('mongoose');
const config = require('./config.json');

(async () => {
  await mongoose.connect(config.mongoConnectionString);
  console.log('MongoDB Connected');

  // List all collections
  const collections = await mongoose.connection.db.listCollections().toArray();
  console.log('\n=== Collections in this DB ===');
  collections.forEach(c => console.log(' -', c.name));

  // Check applications collection
  const appsCollection = mongoose.connection.db.collection('applications');
  const totalApps = await appsCollection.countDocuments();
  console.log(`\n=== applications collection: ${totalApps} total docs ===`);

  // Show all distinct statuses
  const statuses = await appsCollection.distinct('status');
  console.log('Distinct statuses found:', statuses);

  // Show first 5 docs
  const sample = await appsCollection.find({}).limit(5).toArray();
  console.log('\nSample docs:');
  sample.forEach(d => console.log(JSON.stringify({ _id: d._id, company: d.company, status: d.status, employee: d.employee })));

  await mongoose.disconnect();
  process.exit();
})();
