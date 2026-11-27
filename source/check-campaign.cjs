const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { startingTileIssue } = require('./js/engine-archive.js');

// Archived boards use their original geometry to reopen saved games.
// The current catalogue is the set of boards a player can start today.
const mainFeature = {
  morning: null, aurora: 'plate', volcanic: 'cracks', wind: 'wind',
  harbor: 'crate', grotto: 'tunnels', timber: 'ridges'
};

function checkCampaign(levels) {
  for (const [index, level] of levels.entries()) {
    const field = mainFeature[level.theme];
    const feature = level[field];
    if (level.mirror || level.shoals?.length || level.startTide || level.rope)
      throw new Error('Stage ' + (index + 1) + ' contains a removed mechanic.');
    if (field === undefined || (field && (!feature ||
        (typeof feature === 'object' && Object.keys(feature).length === 0))))
      throw new Error('Stage ' + (index + 1) + ' is missing its theme mechanic.');
    const issue = startingTileIssue(level);
    if (issue) throw new Error('Stage ' + (index + 1) + ' (' + level.name + '), ' + issue);
  }
}

function checkFile() {
  const context = { document: { documentElement: { style: { setProperty() {} } } } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'js/campaign.js'), 'utf8'), context);
  checkCampaign(context.HUDDLE_LEVELS);
}

module.exports = { checkCampaign, checkFile };
