class Solution {
public:
    vector<int> topKFrequent(vector<int>& nums, int k) {

        unordered_map<int , int> mp;

        for(auto num : nums){
            mp[num]++;
        }

        vector<pair<int , int>> p;

        for(auto n : mp){
            p.push_back({n.first , n.second});
        }

        sort(p.begin() , p.end() , [](pair <int , int> a , pair <int , int> b)
         {return a.second > b.second;
         
         });

        vector<int> ans;

        for(int i = 0; i<k; i++){
            ans.push_back(p[i].first);
        }

        return ans;
        
    }
};